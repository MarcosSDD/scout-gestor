import hashlib
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken

from common.emailing import send_password_reset
from common.identity import resolve_user_by_identity_email, normalize_identity_email
from personas.models import EstadoPersona, PasswordResetToken, PasswordSecurityState

logger = logging.getLogger(__name__)
TOKEN_UNAVAILABLE_MESSAGE = "Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado."


def _digest(raw):
    return hashlib.sha256(raw.encode("utf-8")).hexdigest() if raw else None


def password_epoch(user):
    state = PasswordSecurityState.objects.filter(usuario_id=user.pk).only("password_changed_at").first()
    return int(state.password_changed_at.timestamp() * 1_000_000) if state and state.password_changed_at else 0


def password_epoch_matches(user, claim):
    try:
        return int(claim or 0) >= password_epoch(user)
    except (TypeError, ValueError):
        return False


@transaction.atomic
def mark_password_changed(user):
    now = timezone.now()
    state, _ = PasswordSecurityState.objects.select_for_update().get_or_create(usuario_id=user.pk)
    state.password_changed_at = now
    state.save(update_fields=["password_changed_at", "updated_at"])
    # Blacklisting refresh tokens is best effort for tokens created before the
    # state epoch; access JWTs are rejected by password_epoch_matches.
    for outstanding in OutstandingToken.objects.filter(user_id=user.pk):
        BlacklistedToken.objects.get_or_create(token=outstanding)


def _eligible_user(email):
    user = resolve_user_by_identity_email(normalize_identity_email(email))
    if not user or not user.is_active:
        return None
    persona = getattr(user, "persona", None)
    if persona is not None and persona.estado != EstadoPersona.ACTIVO:
        return None
    return user


@transaction.atomic
def request_password_reset(*, email):
    """Always return without revealing whether an account was eligible."""
    user = _eligible_user(email)
    if user is None:
        return
    user = get_user_model().objects.select_for_update().get(pk=user.pk)
    now = timezone.now()
    PasswordResetToken.objects.select_for_update().filter(
        usuario_id=user.pk, used_at__isnull=True, revoked_at__isnull=True
    ).update(revoked_at=now)
    raw = secrets.token_urlsafe(48)
    token = PasswordResetToken(
        usuario=user, token_hash=_digest(raw),
        expires_at=now + timedelta(hours=getattr(settings, "PASSWORD_RESET_EXPIRY_HOURS", 1)),
    )
    token.full_clean()
    token.save()
    persona = getattr(user, "persona", None)
    recipient = getattr(persona, "email", None) or user.email
    name = (
        f"{persona.nombres} {persona.apellidos}".strip()
        if persona is not None
        else user.get_full_name().strip()
    ) or "integrante scout"
    base = getattr(settings, "PASSWORD_RESET_URL", "http://localhost:4000/reset-password")
    url = f"{base.rstrip('/')}#token={raw}"

    def deliver():
        try:
            send_password_reset(recipient=recipient, name=name, reset_url=url, expires_at=token.expires_at)
            PasswordResetToken.objects.filter(pk=token.pk).update(
                sent_at=timezone.now(), estado_entrega=PasswordResetToken.EstadoEntrega.ENVIADA,
                delivery_error="",
            )
        except Exception:
            # Do not include provider exceptions, recipients, or reset URLs in
            # logs. Delivery state retains the generic operational outcome.
            logger.error("No se pudo enviar correo de recuperación de contraseña")
            PasswordResetToken.objects.filter(pk=token.pk).update(
                estado_entrega=PasswordResetToken.EstadoEntrega.ERROR,
                delivery_error="No se pudo entregar el correo de recuperación.",
            )

    transaction.on_commit(deliver)


@transaction.atomic
def reset_password(*, raw_token, password):
    # Lock user then token, the same order used by request_password_reset().
    # The initial lookup is intentionally unlocked and token usability is
    # rechecked after both locks are acquired.
    candidate = PasswordResetToken.objects.filter(token_hash=_digest(raw_token)).only("pk", "usuario_id").first()
    if candidate is None:
        raise ValidationError(TOKEN_UNAVAILABLE_MESSAGE)
    user = get_user_model().objects.select_for_update().get(pk=candidate.usuario_id)
    token = PasswordResetToken.objects.select_for_update().filter(pk=candidate.pk).first()
    if not token or not token.usable:
        raise ValidationError(TOKEN_UNAVAILABLE_MESSAGE)
    if not user.is_active or (getattr(user, "persona", None) and user.persona.estado != EstadoPersona.ACTIVO):
        raise ValidationError(TOKEN_UNAVAILABLE_MESSAGE)
    from django.contrib.auth.password_validation import validate_password
    validate_password(password, user=user)
    user.set_password(password)
    user.full_clean(exclude=["password"])
    user.save(update_fields=["password"])
    mark_password_changed(user)
    now = timezone.now()
    token.used_at = now
    token.save(update_fields=["used_at", "updated_at"])
    PasswordResetToken.objects.filter(usuario_id=user.pk, used_at__isnull=True, revoked_at__isnull=True).exclude(pk=token.pk).update(revoked_at=now)


@transaction.atomic
def change_password(*, user, current_password, password):
    """Rotate an authenticated user's password and invalidate all sessions."""
    locked_user = get_user_model().objects.select_for_update().get(pk=user.pk)
    if not locked_user.check_password(current_password):
        raise ValidationError("La contraseña actual no es válida.")
    if locked_user.check_password(password):
        raise ValidationError("La nueva contraseña debe ser diferente.")
    from django.contrib.auth.password_validation import validate_password
    validate_password(password, user=locked_user)
    locked_user.set_password(password)
    locked_user.full_clean(exclude=["password"])
    locked_user.save(update_fields=["password"])
    mark_password_changed(locked_user)
    PasswordResetToken.objects.filter(
        usuario_id=locked_user.pk, used_at__isnull=True, revoked_at__isnull=True
    ).update(revoked_at=timezone.now())


def password_reset_token_status(*, raw_token):
    """Check availability without consuming; reset_password remains authoritative."""
    digest = _digest(raw_token)
    if digest is None:
        return None
    token = PasswordResetToken.objects.select_related("usuario", "usuario__persona").filter(
        token_hash=digest
    ).first()
    if (token is None or not token.usable or not token.usuario.is_active or
            (getattr(token.usuario, "persona", None) and token.usuario.persona.estado != EstadoPersona.ACTIVO)):
        return None
    return token
