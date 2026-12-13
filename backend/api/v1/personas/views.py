import json

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Prefetch, Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, MethodNotAllowed, PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from api.v1.personas.serializers import (
    AdultoDetailSerializer,
    AdultoBajaSerializer,
    AdultoReactivacionSerializer,
    AdultoCertificadoRenewalSerializer,
    AdultoListSerializer,
    AdultoWriteSerializer,
    ApoderadoBeneficiarioListSerializer,
    ApoderadoBeneficiarioWriteSerializer,
    ApoderadoBeneficiarioBajaSerializer,
    ApoderadoDetailSerializer,
    ApoderadoListSerializer,
    ApoderadoWriteSerializer,
    AreaDesarrolloSerializer,
    BeneficiarioBajaSerializer,
    ApoderadoBajaUnidadSerializer,
    BeneficiarioDetailSerializer,
    BeneficiarioAsignacionSerializer,
    BeneficiarioListSerializer,
    BeneficiarioWriteSerializer,
    BeneficiarioEdicionSerializer,
    PersonaDetailSerializer,
    PersonaListSerializer,
    PersonaWriteSerializer,
    RegistroProgresionScoutListSerializer,
    RegistroProgresionScoutWriteSerializer,
    ValidarRutSerializer,
    AltaBeneficiarioConApoderadoSerializer,
    AltaBeneficiarioConApoderadoExistenteSerializer,
    AltaApoderadoConBeneficiariosSerializer,
    AltaAdultoSerializer,
    ApoderadoAltaOptionSerializer,
    ApoderadoEdicionSerializer,
    AdultoEdicionSerializer,
)
from api.v1.access import (
    can_download_adulto_certificate,
    can_renew_adulto_certificate,
    can_reassign_beneficiario,
    can_manage_adulto_team,
    can_edit_apoderado,
    can_edit_apoderado_committee,
    can_edit_beneficiario,
    can_edit_persona,
    can_edit_persona_contact,
    can_edit_persona_identity,
    can_replace_persona_photo,
    can_edit_progresion,
    can_manage_group_data,
    can_relevar_responsable_unidad,
    get_editable_unidad_ids,
    get_responsable_grupo_ids,
    is_full_access,
    can_view_persona_photo,
    can_view_persona_portada,
    can_replace_persona_portada,
    get_accessible_adultos_qs,
    get_readable_adultos_qs,
    get_accessible_apoderados_qs,
    get_accessible_beneficiarios_qs,
    get_accessible_personas_qs,
    get_accessible_progresiones_qs,
    can_create_beneficiario_alta,
    can_select_apoderado_for_beneficiario_alta,
    get_apoderados_for_beneficiario_alta,
    get_alta_beneficiario_unidades_qs,
    get_alta_adulto_unidades_qs, get_alta_adulto_roles_permitidos,
    get_alta_apoderado_beneficiarios_qs,
    get_adulto_detail_permissions,
    get_editable_principal_roles,
    get_apoderado_detail_permissions,
    get_beneficiario_detail_permissions,
    get_beneficiario_deactivation_meta,
    get_beneficiario_reassignment_unidades_qs,
    get_persona_detail_permissions,
    can_manage_apoderado_beneficiario,
    get_apoderado_deactivation_units,
)
from api.v1.personas.permissions import CanDeactivateAdulto, CanReactivateAdulto
from api.v1.responses import success_response
from api.v1.personas.services import (
    DuplicatePersonaRutError, create_beneficiario, create_beneficiario_con_apoderado,
    create_beneficiario_con_apoderado_existente, reassign_beneficiario, renew_adulto_certificate,
    update_adulto_profile,
    deactivate_adulto,
    reactivate_adulto,
    create_apoderado_con_beneficiarios,
    edit_beneficiario_compuesto,
    DuplicatePersonaIdentityError,
    edit_apoderado_compuesto,
    get_apoderado_edicion,
    assert_generic_persona_patch_allowed,
    create_adulto_con_asignacion,
    create_apoderado_beneficiario, deactivate_apoderado_beneficiario, deactivate_beneficiario,
    deactivate_apoderado_in_unit,
    reactivate_beneficiario,
    edit_adulto_compuesto,
    issue_account_invitation,
    create_registro_progresion,
)
from api.v1.personas.permissions import (
    CanDeactivateBeneficiario,
    CanEditAdultoProfile,
    CanReactivateBeneficiario,
)
from api.v1.personas.card_meta import card_meta_for_page
from api.v1.pagination import PersonaProgressionPagination
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    AreaDesarrollo,
    Beneficiario,
    Persona,
    RegistroProgresionScout,
)
from unidades.models import AdultoUnidadRol, EstadoUnidad, RolAdultoUnidad
from unidades.services import ResponsableRelevoConflict


class AltaConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "No se pudo completar el alta"
    default_code = "conflict"


class _FileWriteThrottleMixin:
    throttle_scope = "file_upload"

    def get_throttles(self):
        if self.request.method in {"POST", "PATCH", "PUT"}:
            return [ScopedRateThrottle()]
        return super().get_throttles()


class _ListResponseMixin:
    def _list_response(self, queryset, serializer_class, *, include_card_meta=False, context=None):
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = serializer_class(page, many=True, context=context)
            paginated_response = self.get_paginated_response(serializer.data)
            meta = {
                "count": paginated_response.data["count"],
                "next": paginated_response.data["next"],
                "previous": paginated_response.data["previous"],
            }
            if include_card_meta:
                meta["cards"] = card_meta_for_page(user=self.request.user, page=page)
            return success_response(data=serializer.data, meta=meta)

        serializer = serializer_class(queryset, many=True, context=context)
        meta = {"cards": card_meta_for_page(user=self.request.user, page=queryset)} if include_card_meta else None
        return success_response(data=serializer.data, meta=meta)

    def _include_card_meta(self):
        return self.request.query_params.get("include_card_meta") == "true"


def _integer_query_param(request, name):
    value = request.query_params.get(name)
    if not value:
        return None
    try:
        return int(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError({name: "Debe ser un entero valido"}) from exc


def _boolean_query_param(request, name):
    value = request.query_params.get(name)
    if not value:
        return None
    normalized = value.strip().lower()
    if normalized in {"true", "1", "yes", "si"}:
        return True
    if normalized in {"false", "0", "no"}:
        return False
    raise ValidationError({name: "Debe ser true o false"})


def _inject_persona_media(request, data, *, target="beneficiario"):
    """Move multipart image controls into the selected nested persona block.

    Multipart clients send files (and restore flags) as top-level parts, while
    the composed serializers deliberately keep persona data nested.  Keeping
    this operation here prevents the different composed endpoints from
    drifting in what they accept.
    """
    media = {
        name: request.FILES[name] for name in ("foto", "portada") if name in request.FILES
    }
    media.update({
        name: request.data[name]
        for name in ("restaurar_foto", "restaurar_portada")
        if name in request.data
    })
    if media:
        duplicate = set(media) & set(data.get(target, {}))
        if duplicate:
            raise ValidationError({
                field: "No duplique este campo entre el bloque JSON y las partes multipart"
                for field in sorted(duplicate)
            })
        data.setdefault(target, {}).update(media)


def _authorize_persona_media(user, persona, fields):
    """Apply the dedicated authorization policy for private media writes."""
    if fields & {"foto", "restaurar_foto"} and not can_replace_persona_photo(user, persona):
        raise PermissionDenied("No tiene permisos para editar esta foto")
    if fields & {"portada", "restaurar_portada"} and not can_replace_persona_portada(user, persona):
        raise PermissionDenied("No tiene permisos para editar esta portada")


def _multipart_nested_persona_payload(
    request,
    *,
    beneficiary_key="beneficiario",
    media_target=None,
    json_keys=None,
):
    """Normalize the public multipart contract into nested serializer data.

    JSON parts are named ``persona``/``beneficiario`` and image parts remain
    top-level as ``foto`` and ``portada``.  ``apoderado`` is only an object in
    the composed alta with a new guardian; the alta with an existing guardian
    sends the guardian id as a scalar part instead.
    """
    media_names = {"foto", "portada", "restaurar_foto", "restaurar_portada"}
    data = {key: value for key, value in request.data.items() if key not in {"persona", beneficiary_key} | media_names}
    keys = json_keys if json_keys is not None else ("persona", beneficiary_key, "apoderado")
    for key in keys:
        raw = request.data.get(key)
        if raw is not None:
            try:
                value = json.loads(raw)
            except (TypeError, json.JSONDecodeError) as exc:
                raise ValidationError({key: "Debe contener un objeto JSON valido"}) from exc
            if not isinstance(value, dict):
                raise ValidationError({key: "Debe contener un objeto JSON valido"})
            data[key] = value
    _inject_persona_media(request, data, target=media_target or beneficiary_key)
    return data


def _filter_person_search(queryset, search, prefix="persona__"):
    if not search:
        return queryset
    search = search.strip()
    return queryset.filter(
        Q(**{f"{prefix}nombres__icontains": search})
        | Q(**{f"{prefix}apellidos__icontains": search})
    )


def _detail(serializer_class, instance, request):
    return serializer_class(instance, context={"request": request}).data


def _reject_immutable_relationships(request, fields):
    prohibited = set(request.data) & set(fields)
    if prohibited:
        raise ValidationError({field: "Esta relacion no puede modificarse por este endpoint" for field in prohibited})


def _reject_persona_fields_for_own_guardian(request):
    permitted = {"direccion", "telefono", "email", "foto"}
    prohibited = set(request.data) - permitted
    if prohibited:
        raise ValidationError({field: "Los apoderados solo pueden modificar sus datos de contacto y foto" for field in prohibited})


def _reject_unexpected_fields(request, allowed_fields):
    unexpected = set(request.data) - set(allowed_fields)
    if unexpected:
        raise ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in unexpected})


def _private_file_response(field_file, *, attachment=False):
    response = FileResponse(field_file.open("rb"), as_attachment=attachment, filename=field_file.name.rsplit("/", 1)[-1])
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


class PersonaListCreateView(_FileWriteThrottleMixin, _ListResponseMixin, GenericAPIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        queryset = get_accessible_personas_qs(self.request.user).order_by("apellidos", "nombres")

        estado = self.request.query_params.get("estado")
        if estado:
            queryset = queryset.filter(estado=estado)

        search = self.request.query_params.get("search")
        if search:
            search = search.strip()
            queryset = queryset.filter(Q(nombres__icontains=search) | Q(apellidos__icontains=search))

        return queryset

    def get(self, request):
        return self._list_response(self.get_queryset(), PersonaListSerializer)

    def post(self, request):
        raise MethodNotAllowed("POST")


class PersonaRetrieveUpdateView(_FileWriteThrottleMixin, GenericAPIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    queryset = Persona.objects.order_by("apellidos", "nombres")

    def get_queryset(self):
        return get_accessible_personas_qs(self.request.user).order_by("apellidos", "nombres")

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = PersonaDetailSerializer(instance, context={"request": request})
        return success_response(data=serializer.data, meta={"permissions": get_persona_detail_permissions(request.user, instance)})

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        try:
            instance = assert_generic_persona_patch_allowed(user=request.user, persona=instance)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        fields = set(request.data)
        if not fields:
            if not can_edit_persona(request.user, instance):
                raise PermissionDenied("No tiene permisos para editar esta persona")
            raise ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        allowed_fields = {
            "rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo",
            "direccion", "telefono", "email", "foto", "portada", "estado",
            "restaurar_foto", "restaurar_portada",
        }
        _reject_unexpected_fields(request, allowed_fields)
        if "estado" in fields:
            raise PermissionDenied("El estado no puede modificarse por este endpoint")
        if "nombre_social" in fields:
            is_beneficiario = hasattr(instance, "beneficiario")
            is_adult_leader = (
                hasattr(instance, "adulto")
                and instance.adulto.rol_principal in {"DIRIGENTE", "GUIADORA"}
            )
            if not (is_beneficiario or is_adult_leader):
                raise PermissionDenied("El nombre social no puede modificarse para este perfil")

        identity_fields = {"rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo"}
        contact_fields = {
            "direccion", "telefono", "email", "foto", "portada",
            "restaurar_foto", "restaurar_portada",
        }
        if fields & identity_fields and not can_edit_persona_identity(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar la identidad de esta persona")
        if fields & contact_fields and not can_edit_persona_contact(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar el contacto de esta persona")
        _authorize_persona_media(request.user, instance, fields)
        serializer = PersonaWriteSerializer(
            instance, data=request.data, partial=True, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        payload = _detail(PersonaDetailSerializer, instance, request)
        return success_response(data=payload, message="Persona actualizada")


class ValidarRutView(APIView):
    def post(self, request):
        serializer = ValidarRutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = {
            "rut": serializer.validated_data["rut"],
            "valido": True,
        }
        return success_response(data=payload, message="RUT valido")


class AdultoListCreateView(_FileWriteThrottleMixin, _ListResponseMixin, GenericAPIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    queryset = Adulto.objects.select_related("persona").order_by("persona__apellidos", "persona__nombres")

    def get_queryset(self):
        queryset = get_readable_adultos_qs(self.request.user).select_related("persona").order_by(
            "persona__apellidos", "persona__nombres"
        )

        queryset = _filter_person_search(queryset, self.request.query_params.get("search"))
        estado = self.request.query_params.get("estado", "").strip().upper()
        if estado in {"ACTIVO", "INACTIVO"}:
            queryset = queryset.filter(activo=estado == "ACTIVO")
        elif estado:
            queryset = queryset.none()
        rol_principal = self.request.query_params.get("rol_principal")
        if rol_principal:
            queryset = queryset.filter(rol_principal=rol_principal)
        certificado_vigente = _boolean_query_param(self.request, "certificado_vigente")
        if certificado_vigente is not None:
            if certificado_vigente:
                queryset = queryset.filter(
                    certificado_inhabilidades__isnull=False,
                    certificado_vigencia_hasta__gte=timezone.localdate(),
                ).exclude(certificado_inhabilidades="")
            else:
                queryset = queryset.filter(
                    Q(certificado_vigencia_hasta__lt=timezone.localdate())
                    | Q(certificado_vigencia_hasta__isnull=True)
                )
        unidad_id = _integer_query_param(self.request, "unidad_id")
        if unidad_id:
            queryset = queryset.filter(asignaciones_unidad__unidad_id=unidad_id)
        grupo_id = _integer_query_param(self.request, "grupo_id")
        if grupo_id:
            queryset = queryset.filter(asignaciones_unidad__unidad__grupo_id=grupo_id)
        return queryset.distinct()

    def get(self, request):
        response = self._list_response(
            self.get_queryset(), AdultoListSerializer, include_card_meta=self._include_card_meta()
        )
        response.data.setdefault("meta", {})["permissions"] = {
            "can_create": get_alta_adulto_unidades_qs(request.user).exists()
        }
        return response

    def post(self, request):
        if not (request.user.is_staff or request.user.is_superuser):
            raise PermissionDenied("No tiene permisos para crear adultos")
        serializer = AdultoWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        payload = _detail(AdultoDetailSerializer, instance, request)
        return success_response(data=payload, message="Adulto creado", status_code=status.HTTP_201_CREATED)


class AltaAdultoView(_FileWriteThrottleMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        serializer = AltaAdultoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        unidad = data["unidad"]
        if (unidad.estado != EstadoUnidad.ACTIVA
                or not get_alta_adulto_unidades_qs(request.user).filter(pk=unidad.pk).exists()):
            raise PermissionDenied("No tiene permisos para crear adultos en esta unidad")
        if data["rol_unidad"] not in get_alta_adulto_roles_permitidos(request.user, unidad):
            raise PermissionDenied("No tiene permisos para asignar este rol")
        if Persona.objects.filter(rut=data["rut"]).exists():
            raise AltaConflict()
        try:
            adulto, asignacion = create_adulto_con_asignacion(user=request.user, data=data)
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DuplicatePersonaIdentityError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        return success_response(
            data={"adulto": {"id": adulto.pk, "persona": adulto.persona_id},
                  "asignacion": {"id": asignacion.pk, "unidad": asignacion.unidad_id, "rol": asignacion.rol}},
            message="Alta de adulto creada", status_code=status.HTTP_201_CREATED,
        )


class AdultoInvitacionView(_FileWriteThrottleMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "invitation_send"

    def post(self, request, pk):
        adulto = get_object_or_404(
            get_accessible_adultos_qs(request.user).select_related("persona"),
            pk=pk,
        )
        from api.v1.access import can_send_invitation
        if not can_send_invitation(request.user, adulto):
            raise PermissionDenied("No tiene permisos para enviar esta invitación")
        try:
            issue_account_invitation(persona=adulto.persona, created_by=request.user)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        invitation = adulto.persona.invitaciones_cuenta.order_by("-created_at").first()
        delivery_status = invitation.estado_entrega if invitation else "PENDIENTE"
        return success_response(
            data={"delivery_status": delivery_status},
            message="Invitación procesada" if delivery_status == "ENVIADA" else "Invitación registrada; la entrega está pendiente o falló",
        )


class AdultoRetrieveUpdateView(_FileWriteThrottleMixin, GenericAPIView):
    permission_classes = [IsAuthenticated, CanEditAdultoProfile]
    queryset = Adulto.objects.select_related("persona")

    def get_queryset(self):
        readable = get_readable_adultos_qs(self.request.user)
        if self.request.method == "GET":
            queryset = readable
        else:
            # Keep the existing write lookup for representatives/staff, while
            # allowing a same-group reader to reach the explicit write
            # permission (and receive 403 rather than silently changing the
            # read scope into write authority).
            queryset = get_accessible_adultos_qs(self.request.user) | readable
        return queryset.select_related("persona").distinct()

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = AdultoDetailSerializer(instance, context={"request": request})
        return success_response(
            data=serializer.data,
            meta={
                "permissions": get_adulto_detail_permissions(request.user, instance),
                "roles_editables": get_editable_principal_roles(request.user, instance),
            },
        )

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_manage_adulto_team(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar adultos")
        self.check_object_permissions(request, instance)
        # Identity is edited through the Persona policy. Certificates have a
        # separate protected endpoint; neither may be smuggled through this
        # profile PATCH.
        prohibited = set(request.data) - {"rol_principal"}
        if prohibited:
            raise ValidationError({field: "Este campo solo puede modificarse mediante su endpoint autorizado" for field in prohibited})
        serializer = AdultoWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        try:
            instance = update_adulto_profile(
                user=request.user,
                adulto=instance,
                data=serializer.validated_data,
            )
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        payload = _detail(AdultoDetailSerializer, instance, request)
        return success_response(data=payload, message="Adulto actualizado")


class AdultoBajaView(GenericAPIView):
    """Dedicated lifecycle command; generic profile edits cannot change it."""

    permission_classes = [IsAuthenticated, CanDeactivateAdulto]

    def post(self, request, pk):
        adulto = get_object_or_404(
            get_accessible_adultos_qs(request.user).select_related("persona"), pk=pk
        )
        self.check_object_permissions(request, adulto)
        serializer = AdultoBajaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            adulto = deactivate_adulto(
                user=request.user,
                adulto_id=adulto.pk,
                motivo_baja=serializer.validated_data["motivo_baja"],
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data=_detail(AdultoDetailSerializer, adulto, request),
            message="Adulto dado de baja; su asignación a la unidad se conserva",
        )


class AdultoReactivacionView(GenericAPIView):
    permission_classes = [IsAuthenticated, CanReactivateAdulto]

    def post(self, request, pk):
        adulto = get_object_or_404(
            get_accessible_adultos_qs(request.user).select_related("persona"), pk=pk
        )
        self.check_object_permissions(request, adulto)
        serializer = AdultoReactivacionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            adulto = reactivate_adulto(
                user=request.user,
                adulto_id=adulto.pk,
                motivo_reactivacion=serializer.validated_data["motivo_reactivacion"],
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data=_detail(AdultoDetailSerializer, adulto, request),
            message="Adulto reactivado; su asignación y cargo se conservan",
        )


class AdultoEdicionView(_FileWriteThrottleMixin, GenericAPIView):
    """Unified, atomic adult profile editor."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        readable = get_readable_adultos_qs(self.request.user)
        if self.request.method == "GET":
            # The composed editor is a write-oriented surface.  The broader
            # same-group adult read scope belongs to the list/detail endpoints
            # and must not expose this editor to assistants inspecting another
            # unit's adult profile.
            queryset = get_accessible_adultos_qs(self.request.user)
        else:
            queryset = get_accessible_adultos_qs(self.request.user) | readable
        return queryset.select_related("persona").distinct()

    def _get(self, pk):
        return get_object_or_404(self.get_queryset(), pk=pk)

    def get(self, request, pk):
        adulto = self._get(pk)
        permissions = get_adulto_detail_permissions(request.user, adulto)
        can_identity = can_edit_persona_identity(request.user, adulto.persona)
        can_contact = can_edit_persona_contact(request.user, adulto.persona)
        can_photo = can_replace_persona_photo(request.user, adulto.persona)
        can_portada = can_replace_persona_portada(request.user, adulto.persona)
        role_allowed = bool(permissions["can_edit"] and get_editable_principal_roles(request.user, adulto))
        can_edit = bool(can_identity or can_contact or can_photo or role_allowed or permissions["can_manage_adult_assignments"])
        persona = adulto.persona
        persona_data = {}
        if can_identity or can_contact:
            if can_identity:
                persona_data.update({field: getattr(persona, field) for field in ("rut", "nombres", "apellidos", "fecha_nacimiento", "sexo")})
            if can_contact:
                persona_data.update({
                    field: getattr(persona, field)
                    for field in ("direccion", "telefono", "email")
                })
                persona_data["foto_disponible"] = bool(persona.foto and can_view_persona_photo(request.user, persona))
                persona_data["portada_disponible"] = bool(persona.portada and can_view_persona_portada(request.user, persona))
        data = {"persona": persona_data, "adulto": {}, "asignacion": {}}
        if role_allowed:
            data["adulto"]["rol_principal"] = adulto.rol_principal

        catalogos = {}
        assignment_manager = permissions["can_manage_adult_assignments"]
        assignments = adulto.asignaciones_unidad.filter(
            unidad__estado=EstadoUnidad.ACTIVA,
        ).select_related("unidad").order_by("pk")
        handoff_unit_ids = [
            assignment.unidad_id
            for assignment in assignments
            if can_relevar_responsable_unidad(request.user, assignment.unidad)
        ]
        if assignment_manager or handoff_unit_ids:
            from api.v1.access import is_full_access
            from unidades.models import AdultoUnidadRol, RolAdultoUnidad
            if assignment_manager and not is_full_access(request.user):
                responsible_group_ids = set(get_responsable_grupo_ids(request.user))
                editable_unit_ids = set(get_editable_unidad_ids(request.user))
                assignments = [
                    assignment for assignment in assignments
                    if assignment.unidad.grupo_id in responsible_group_ids
                    or assignment.unidad_id in editable_unit_ids
                ]
            elif not assignment_manager:
                assignments = [assignment for assignment in assignments if assignment.unidad_id in handoff_unit_ids]
            data["asignaciones"] = [
                {
                    "id": assignment.pk,
                    "unidad": assignment.unidad_id,
                    "unidad_nombre": assignment.unidad.nombre,
                    "rol": assignment.rol,
                }
                for assignment in assignments
            ]
            catalogos["cargos_unidad"] = [
                {"value": value, "label": label}
                for value, label in RolAdultoUnidad.choices
            ]
            data["asignacion"] = {"unidad": None, "rol": None}
        if role_allowed:
            catalogos["roles_principales"] = [
                {"value": value, "label": dict(Adulto._meta.get_field("rol_principal").choices)[value]}
                for value in get_editable_principal_roles(request.user, adulto)
            ]
        return success_response(
            data=data,
            meta={"permissions": {
                "can_edit": can_edit,
                "can_edit_identity": can_identity,
                "can_edit_contact": can_contact,
                "can_replace_photo": can_photo,
                "can_replace_portada": can_portada,
                "can_edit_role": role_allowed,
                "can_manage_adult_assignments": assignment_manager,
            }, "catalogos": catalogos, "responsable_relevo_unidad_ids": handoff_unit_ids},
        )

    def patch(self, request, pk):
        adulto = self._get(pk)
        data = request.data
        # Multipart cannot represent nested objects. The client sends the
        # JSON sections as individual parts and the private image separately;
        # normalize that representation before strict serializer validation.
        if request.content_type and request.content_type.startswith("multipart/"):
            data = {}
            for field in ("persona", "adulto", "asignacion", "asignaciones", "relevo"):
                raw = request.data.get(field)
                if raw is None:
                    continue
                try:
                    value = json.loads(raw)
                except (TypeError, json.JSONDecodeError) as exc:
                    raise ValidationError({field: "Debe contener un objeto JSON valido"}) from exc
                if field == "asignaciones":
                    if not isinstance(value, list):
                        raise ValidationError({field: "Debe contener un array JSON"})
                elif not isinstance(value, dict):
                    raise ValidationError({field: "Debe contener un objeto JSON"})
                data[field] = value
            _inject_persona_media(request, data, target="persona")
        serializer = AdultoEdicionSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        _authorize_persona_media(
            request.user,
            adulto.persona,
            set(data.get("persona", {})),
        )
        try:
            updated = edit_adulto_compuesto(user=request.user, adulto=adulto, data=serializer.validated_data)
        except ResponsableRelevoConflict as exc:
            conflict = APIException(str(exc), code="conflict")
            conflict.status_code = status.HTTP_409_CONFLICT
            raise conflict from exc
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(data=_detail(AdultoDetailSerializer, updated, request), message="Adulto actualizado")


class BeneficiarioListCreateView(_ListResponseMixin, GenericAPIView):
    queryset = Beneficiario.objects.select_related("persona", "rama_actual", "unidad").order_by(
        "persona__apellidos",
        "persona__nombres",
    )

    def get_queryset(self):
        estado = self.request.query_params.get("estado", "").strip().upper()
        return get_accessible_beneficiarios_qs(
            self.request.user, include_inactive=estado in {"", "INACTIVO"}
        ).select_related("persona", "rama_actual", "unidad__grupo").order_by(
            "persona__apellidos",
            "persona__nombres",
        )

    def get(self, request):
        queryset = self.get_queryset()

        unidad_id = _integer_query_param(request, "unidad_id")
        if unidad_id:
            queryset = queryset.filter(unidad_id=unidad_id)

        sin_subgrupo = _boolean_query_param(request, "sin_subgrupo")
        if sin_subgrupo:
            if unidad_id is None:
                raise ValidationError({"unidad_id": "Este parámetro es obligatorio cuando sin_subgrupo es true"})
            queryset = queryset.exclude(membresias_subgrupo__subgrupo__unidad_id=unidad_id)

        rama_id = _integer_query_param(request, "rama_id")
        if rama_id:
            queryset = queryset.filter(rama_actual_id=rama_id)

        grupo_id = _integer_query_param(request, "grupo_id")
        if grupo_id:
            queryset = queryset.filter(unidad__grupo_id=grupo_id)

        estado = request.query_params.get("estado")
        if estado:
            estado = estado.strip().upper()
            if estado in {"ACTIVO", "INACTIVO"}:
                queryset = queryset.filter(activo=estado == "ACTIVO")
            else:
                queryset = queryset.none()

        queryset = _filter_person_search(queryset, request.query_params.get("search"))

        return self._list_response(
            queryset, BeneficiarioListSerializer, include_card_meta=self._include_card_meta()
        )

    def post(self, request):
        raise MethodNotAllowed("POST")


class AltaBeneficiarioView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        payload = _multipart_nested_persona_payload(request) if request.content_type.startswith("multipart/") else request.data
        serializer = AltaBeneficiarioConApoderadoSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        unidad = serializer.validated_data["unidad"]
        if unidad.estado != EstadoUnidad.ACTIVA or not can_create_beneficiario_alta(request.user, unidad):
            raise PermissionDenied("No tiene permisos para crear beneficiarios en esta unidad")
        rut_values = [serializer.validated_data["beneficiario"]["rut"], serializer.validated_data["apoderado"]["rut"]]
        if Persona.objects.filter(rut__in=rut_values).exists():
            raise AltaConflict()
        try:
            beneficiario, apoderado, relation, warnings = create_beneficiario_con_apoderado(
                user=request.user, data=serializer.validated_data
            )
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data={
                "beneficiario": {"id": beneficiario.id, "persona": beneficiario.persona_id},
                "apoderado": {"id": apoderado.id, "persona": apoderado.persona_id},
                "apoderado_beneficiario": {"id": relation.id},
                "unidad": unidad.id,
                "rama_actual": unidad.rama_id,
            },
            message="Alta de beneficiario creada",
            meta={"warnings": warnings},
            status_code=status.HTTP_201_CREATED,
        )


class AltaBeneficiarioApoderadoExistenteView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        payload = (
            _multipart_nested_persona_payload(request, json_keys=("beneficiario",))
            if request.content_type.startswith("multipart/")
            else request.data
        )
        serializer = AltaBeneficiarioConApoderadoExistenteSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        unidad = serializer.validated_data["unidad"]
        guardian = Apoderado.objects.filter(pk=serializer.validated_data["apoderado"]).first()
        if not can_create_beneficiario_alta(request.user, unidad) or unidad.estado != EstadoUnidad.ACTIVA:
            raise PermissionDenied("No tiene permisos para crear beneficiarios en esta unidad")
        if guardian is None or not can_select_apoderado_for_beneficiario_alta(request.user, unidad, guardian):
            raise PermissionDenied("El apoderado no está disponible")
        serializer.validated_data["apoderado"] = guardian
        try:
            beneficiary, guardian, relation, warnings = create_beneficiario_con_apoderado_existente(
                user=request.user, data=serializer.validated_data
            )
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data={
                "beneficiario": {"id": beneficiary.id, "persona": beneficiary.persona_id},
                "apoderado": {"id": guardian.id, "persona": guardian.persona_id},
                "apoderado_beneficiario": {"id": relation.id},
                "unidad": unidad.id,
                "rama_actual": unidad.rama_id,
            },
            message="Alta de beneficiario creada",
            meta={"warnings": warnings},
            status_code=status.HTTP_201_CREATED,
        )

    def get(self, request):
        if "unit_id" in request.query_params:
            raise ValidationError({"unidad_id": "Use este parámetro; unit_id no es válido"})
        unit_id = _integer_query_param(request, "unidad_id")
        if unit_id is None:
            raise ValidationError({"unidad_id": "Este parámetro es obligatorio"})
        unidad = get_object_or_404(
            get_alta_beneficiario_unidades_qs(request.user).filter(estado=EstadoUnidad.ACTIVA), pk=unit_id
        )
        queryset = get_apoderados_for_beneficiario_alta(request.user, unidad).select_related("persona").order_by(
            "persona__apellidos", "persona__nombres", "pk"
        )
        search = request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(persona__nombres__icontains=search) | Q(persona__apellidos__icontains=search))
        return self._list_response(queryset, ApoderadoAltaOptionSerializer)


class ApoderadosAltaOptionsView(AltaBeneficiarioApoderadoExistenteView):
    def post(self, request):
        raise MethodNotAllowed("POST")


class AltaApoderadoView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AltaApoderadoConBeneficiariosSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            guardian, relations = create_apoderado_con_beneficiarios(user=request.user, data=serializer.validated_data)
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data={
                "apoderado": {"id": guardian.id, "persona": guardian.persona_id},
                "apoderado_beneficiarios": [
                    {"id": relation.id, "beneficiario": relation.beneficiario_id} for relation in relations
                ],
            },
            message="Apoderado creado",
            status_code=status.HTTP_201_CREATED,
        )


class BeneficiariosAltaApoderadoOptionsView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = get_alta_apoderado_beneficiarios_qs(request.user).select_related("persona").order_by(
            "persona__apellidos", "persona__nombres", "pk"
        )
        search = request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(persona__nombres__icontains=search) | Q(persona__apellidos__icontains=search))
        return self._list_response(queryset, ApoderadoAltaOptionSerializer)


class BeneficiarioRetrieveUpdateView(GenericAPIView):
    queryset = Beneficiario.objects.select_related("persona", "rama_actual", "unidad").prefetch_related(
        Prefetch(
            "registros_progresion",
            queryset=RegistroProgresionScout.objects.select_related("ciclo").prefetch_related("areas"),
        )
    )

    def get_queryset(self):
        return get_accessible_beneficiarios_qs(self.request.user, include_inactive=True).select_related(
            "persona", "rama_actual", "unidad__grupo"
        ).prefetch_related(
            Prefetch(
                "registros_progresion",
                queryset=RegistroProgresionScout.objects.select_related("ciclo").prefetch_related("areas"),
            )
        )

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = BeneficiarioDetailSerializer(instance, context={"request": request})
        return success_response(data=serializer.data, meta={"permissions": get_beneficiario_detail_permissions(request.user, instance), "deactivation": get_beneficiario_deactivation_meta(request.user, instance)})

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_edit_beneficiario(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar este beneficiario")
        _reject_immutable_relationships(request, {"persona", "rama_actual", "unidad"})
        serializer = BeneficiarioWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if set(serializer.validated_data) - {"fecha_ingreso"}:
            raise ValidationError({field: "Esta relacion no puede modificarse por este endpoint" for field in set(serializer.validated_data) - {"fecha_ingreso"}})
        try:
            instance = edit_beneficiario_compuesto(
                user=request.user,
                beneficiario=instance,
                data={"beneficiario": serializer.validated_data},
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        payload = _detail(BeneficiarioDetailSerializer, instance, request)
        return success_response(data=payload, message="Beneficiario actualizado")


class BeneficiarioBajaView(GenericAPIView):
    permission_classes = [IsAuthenticated, CanDeactivateBeneficiario]

    def post(self, request, pk):
        # Scoped lookup prevents existence disclosure and is intentionally
        # repeated by the transactional service, which is the final authority.
        beneficiary = get_object_or_404(
            get_accessible_beneficiarios_qs(request.user, include_inactive=True), pk=pk
        )
        self.check_object_permissions(request, beneficiary)
        serializer = BeneficiarioBajaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            beneficiary = deactivate_beneficiario(
                user=request.user,
                beneficiario_id=pk,
                motivo_baja=serializer.validated_data["motivo_baja"],
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data=BeneficiarioDetailSerializer(beneficiary, context={"request": request}).data,
            message="Beneficiario dado de baja",
        )


class BeneficiarioReactivacionView(GenericAPIView):
    permission_classes = [IsAuthenticated, CanReactivateBeneficiario]

    def post(self, request, pk):
        beneficiary = get_object_or_404(
            get_accessible_beneficiarios_qs(request.user, include_inactive=True), pk=pk
        )
        self.check_object_permissions(request, beneficiary)
        try:
            beneficiary = reactivate_beneficiario(user=request.user, beneficiario_id=pk)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data=BeneficiarioDetailSerializer(beneficiary, context={"request": request}).data,
            message="Beneficiario reactivado",
        )


class BeneficiarioEdicionView(GenericAPIView):
    """Single atomic endpoint for the editable beneficiary profile fields."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        return get_accessible_beneficiarios_qs(self.request.user).select_related(
            "persona", "unidad__rama", "unidad__grupo", "rama_actual"
        )

    def _get(self, pk):
        return get_object_or_404(self.get_queryset(), pk=pk)

    def get(self, request, pk):
        beneficiary = self._get(pk)
        permissions = get_beneficiario_detail_permissions(request.user, beneficiary)
        persona = beneficiary.persona
        data = {"persona": {}, "beneficiario": {}}
        if permissions["can_edit_identity"]:
            data["persona"].update({field: getattr(persona, field) for field in ("nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo")})
            # RUT is writable on this composed surface when the beneficiary
            # scoped identity policy allows it (including an authorized unit
            # assistant/responsible).  The generic Persona endpoint remains
            # governed by can_edit_persona_identity.
            if permissions["can_edit_identity"]:
                data["persona"]["rut"] = persona.rut
        if permissions["can_edit_contact"]:
            data["persona"].update({field: getattr(persona, field) for field in ("direccion", "telefono", "email")})
            data["persona"]["portada_disponible"] = bool(persona.portada and can_view_persona_portada(request.user, persona))
        if permissions["can_edit_profile_data"]:
            data["beneficiario"]["fecha_ingreso"] = beneficiary.fecha_ingreso
        if permissions["can_reassign_unit"]:
            data["unidades_disponibles"] = [
                {
                    "id": unit.pk,
                    "nombre": unit.nombre,
                    "rama": {"id": unit.rama_id, "nombre": unit.rama.nombre},
                }
                for unit in get_beneficiario_reassignment_unidades_qs(request.user, beneficiary).select_related("rama")
            ]
        data["contexto"] = {"unidad": {"id": beneficiary.unidad_id, "nombre": beneficiary.unidad.nombre if beneficiary.unidad else None}, "rama": {"id": beneficiary.rama_actual_id, "nombre": beneficiary.rama_actual.nombre if beneficiary.rama_actual else None}}
        return success_response(data=data, meta={"permissions": {"can_edit": permissions["can_edit"], "can_edit_identity": permissions["can_edit_identity"], "can_edit_contact": permissions["can_edit_contact"], "can_replace_photo": can_replace_persona_photo(request.user, persona), "can_replace_portada": can_replace_persona_portada(request.user, persona), "can_download_portada": can_view_persona_portada(request.user, persona), "can_edit_profile_data": permissions["can_edit_profile_data"], "can_reassign_unit": permissions["can_reassign_unit"]}})

    def patch(self, request, pk):
        beneficiary = self._get(pk)
        payload = (
            _multipart_nested_persona_payload(request, media_target="persona")
            if request.content_type.startswith("multipart/")
            else request.data
        )
        serializer = BeneficiarioEdicionSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        _authorize_persona_media(
            request.user,
            beneficiary.persona,
            set(payload.get("persona", {})),
        )
        try:
            updated = edit_beneficiario_compuesto(user=request.user, beneficiario=beneficiary, data=serializer.validated_data)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DuplicatePersonaRutError as exc:
            raise AltaConflict() from exc
        except DuplicatePersonaIdentityError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(data=_detail(BeneficiarioDetailSerializer, updated, request), message="Beneficiario actualizado")


class BeneficiarioAsignacionView(GenericAPIView):
    queryset = Beneficiario.objects.select_related("persona", "unidad__grupo")

    def patch(self, request, pk):
        beneficiario = get_object_or_404(self.queryset, pk=pk)
        _reject_unexpected_fields(request, {"rama_actual", "unidad"})
        serializer = BeneficiarioAsignacionSerializer(beneficiario, data=request.data)
        serializer.is_valid(raise_exception=True)
        destination = serializer.validated_data["unidad"]
        if not can_reassign_beneficiario(request.user, beneficiario, destination):
            raise PermissionDenied("No tiene permisos para reasignar este beneficiario")
        try:
            beneficiario = reassign_beneficiario(user=request.user, beneficiario=beneficiario, data=serializer.validated_data)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        payload = _detail(BeneficiarioDetailSerializer, beneficiario, request)
        return success_response(data=payload, message="Asignacion de beneficiario actualizada")


class AreaDesarrolloListView(_ListResponseMixin, GenericAPIView):
    queryset = AreaDesarrollo.objects.order_by("nombre")

    def get(self, request):
        return self._list_response(self.get_queryset(), AreaDesarrolloSerializer)


class RegistroProgresionScoutListCreateView(_ListResponseMixin, GenericAPIView):
    queryset = RegistroProgresionScout.objects.select_related("beneficiario__persona", "ciclo").prefetch_related("areas")
    pagination_class = PersonaProgressionPagination

    def get_queryset(self):
        return get_accessible_progresiones_qs(self.request.user).select_related(
            "beneficiario__persona", "ciclo"
        ).prefetch_related("areas")

    def get(self, request):
        queryset = self.get_queryset()

        beneficiario_id = request.query_params.get("beneficiario_id")
        if beneficiario_id:
            queryset = queryset.filter(beneficiario_id=beneficiario_id)

        area_id = request.query_params.get("area_id")
        if area_id:
            queryset = queryset.filter(areas__id=area_id)

        tipo = request.query_params.get("tipo")
        if tipo:
            queryset = queryset.filter(tipo=tipo)

        fecha_desde = request.query_params.get("fecha_desde")
        if fecha_desde:
            queryset = queryset.filter(fecha__gte=fecha_desde)

        fecha_hasta = request.query_params.get("fecha_hasta")
        if fecha_hasta:
            queryset = queryset.filter(fecha__lte=fecha_hasta)

        queryset = queryset.distinct().order_by("-fecha", "-id")
        return self._list_response(queryset, RegistroProgresionScoutListSerializer)

    def post(self, request):
        serializer = RegistroProgresionScoutWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        beneficiario = serializer.validated_data["beneficiario"]
        if not can_edit_beneficiario(request.user, beneficiario):
            raise PermissionDenied("No tiene permisos para crear progresiones para este beneficiario")
        try:
            instance = create_registro_progresion(user=request.user, data=serializer.validated_data)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        payload = RegistroProgresionScoutListSerializer(instance, context={"request": request}).data
        return success_response(data=payload, message="Registro de progresion creado", status_code=status.HTTP_201_CREATED)


class RegistroProgresionScoutRetrieveUpdateView(GenericAPIView):
    queryset = RegistroProgresionScout.objects.select_related("beneficiario__persona", "ciclo").prefetch_related("areas")

    def get_queryset(self):
        return get_accessible_progresiones_qs(self.request.user).select_related(
            "beneficiario__persona", "ciclo"
        ).prefetch_related("areas")

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = RegistroProgresionScoutListSerializer(instance, context={"request": request})
        return success_response(data=serializer.data, meta={"permissions": {"can_edit": can_edit_progresion(request.user, instance)}})

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_edit_progresion(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar esta progresion")
        _reject_immutable_relationships(request, {"beneficiario"})
        serializer = RegistroProgresionScoutWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        payload = RegistroProgresionScoutListSerializer(instance, context={"request": request}).data
        return success_response(data=payload, message="Registro de progresion actualizado")


def _apoderado_edicion_payload(guardian, relations, permissions):
    persona = guardian.persona
    persona_data = {}
    if permissions["can_edit_identity"]:
        persona_data.update({
            "rut": persona.rut,
            "nombres": persona.nombres,
            "apellidos": persona.apellidos,
            "fecha_nacimiento": persona.fecha_nacimiento,
            "sexo": persona.sexo,
        })
    if permissions["can_edit_contact"]:
        persona_data.update({
            "direccion": persona.direccion,
            "telefono": persona.telefono,
            "email": persona.email,
        })
    return {
        "persona": persona_data,
        "apoderado": {"id": guardian.pk},
        "relaciones": [
            {
                "id": relation.pk,
                "parentesco": relation.parentesco,
                "autoriza_salidas_terreno": relation.autoriza_salidas_terreno,
                "fecha_autorizacion": relation.fecha_autorizacion,
                "beneficiario": {
                    "id": relation.beneficiario_id,
                    "persona": {
                        "id": relation.beneficiario.persona_id,
                        "nombres": relation.beneficiario.persona.nombres,
                        "apellidos": relation.beneficiario.persona.apellidos,
                        "estado": relation.beneficiario.persona.estado,
                    },
                    "unidad": (
                        {
                            "id": relation.beneficiario.unidad_id,
                            "nombre": relation.beneficiario.unidad.nombre,
                            "rama": {
                                "id": relation.beneficiario.unidad.rama_id,
                                "nombre": relation.beneficiario.unidad.rama.nombre,
                            },
                        }
                        if relation.beneficiario.unidad_id and relation.beneficiario.unidad else None
                    ),
                },
            }
            for relation in relations
        ],
    }


class ApoderadoEdicionView(GenericAPIView):
    """Single atomic edit surface for guardian identity/contact/links."""

    permission_classes = [IsAuthenticated]

    def _current(self, request, pk):
        result = get_apoderado_edicion(user=request.user, apoderado_id=pk)
        if result is None:
            from django.http import Http404
            raise Http404
        return result

    def get(self, request, pk):
        guardian, relations, permissions = self._current(request, pk)
        return success_response(
            data=_apoderado_edicion_payload(guardian, relations, permissions),
            meta={"permissions": permissions},
        )

    def patch(self, request, pk):
        serializer = ApoderadoEdicionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # The service repeats every authorization decision after locking all
        # account, scope, profile, relationship, beneficiary and unit rows.
        try:
            guardian = edit_apoderado_compuesto(
                user=request.user,
                apoderado_id=pk,
                data=serializer.validated_data,
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DuplicatePersonaIdentityError as exc:
            raise AltaConflict() from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        current = self._current(request, pk)
        guardian, relations, permissions = current
        return success_response(
            data=_apoderado_edicion_payload(guardian, relations, permissions),
            message="Apoderado actualizado",
        )


class ApoderadoListCreateView(_ListResponseMixin, GenericAPIView):
    queryset = Apoderado.objects.select_related("persona").order_by("persona__apellidos", "persona__nombres")

    def get_queryset(self):
        estado = self.request.query_params.get("estado", "").strip().upper()
        queryset = get_accessible_apoderados_qs(
            self.request.user, include_inactive=estado in {"", "INACTIVO"}
        ).select_related("persona").order_by(
            "persona__apellidos", "persona__nombres"
        )

        queryset = _filter_person_search(queryset, self.request.query_params.get("search"))
        es_miembro_comite = _boolean_query_param(self.request, "es_miembro_comite")
        if es_miembro_comite is not None:
            queryset = queryset.filter(es_miembro_comite=es_miembro_comite)
        beneficiario_id = _integer_query_param(self.request, "beneficiario_id")
        if beneficiario_id:
            queryset = queryset.filter(relaciones_beneficiarios__beneficiario_id=beneficiario_id, relaciones_beneficiarios__activo=True)
        unidad_id = _integer_query_param(self.request, "unidad_id")
        if unidad_id:
            queryset = queryset.filter(relaciones_beneficiarios__beneficiario__unidad_id=unidad_id)
        grupo_id = _integer_query_param(self.request, "grupo_id")
        if grupo_id:
            queryset = queryset.filter(relaciones_beneficiarios__beneficiario__unidad__grupo_id=grupo_id)
        if estado not in {"", "ACTIVO", "INACTIVO"}:
            queryset = queryset.none()
        elif unidad_id:
            active_in_unit = Q(
                relaciones_beneficiarios__beneficiario__unidad_id=unidad_id,
                relaciones_beneficiarios__activo=True,
                relaciones_beneficiarios__beneficiario__activo=True,
                relaciones_beneficiarios__beneficiario__persona__estado=EstadoPersona.ACTIVO,
            )
            if estado == "ACTIVO":
                queryset = queryset.filter(active_in_unit)
            elif estado == "INACTIVO":
                queryset = queryset.exclude(active_in_unit)
        elif estado:
            queryset = queryset.filter(activo=estado == "ACTIVO")
        return queryset.distinct()

    def get(self, request):
        response = self._list_response(
            self.get_queryset(),
            ApoderadoListSerializer,
            include_card_meta=self._include_card_meta(),
            context={"unidad_id": _integer_query_param(request, "unidad_id")},
        )
        meta = response.data.setdefault("meta", {})
        meta["permissions"] = {
            "can_create": get_alta_apoderado_beneficiarios_qs(request.user).exists(),
        }
        return response

    def post(self, request):
        raise MethodNotAllowed("POST")


class ApoderadoRetrieveUpdateView(GenericAPIView):
    queryset = Apoderado.objects.select_related("persona")

    def get_queryset(self):
        return get_accessible_apoderados_qs(self.request.user, include_inactive=True).select_related("persona")

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = ApoderadoDetailSerializer(instance, context={"request": request})
        units = get_apoderado_deactivation_units(request.user, instance)
        return success_response(
            data=serializer.data,
            meta={
                "permissions": get_apoderado_detail_permissions(request.user, instance),
                "deactivation": {"unidades": [{"id": unit.pk, "nombre": unit.nombre} for unit in units]},
            },
        )

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_edit_apoderado(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar este apoderado")
        if not request.data:
            raise ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        _reject_unexpected_fields(request, {"es_miembro_comite", "rol_comite"})
        if not can_edit_apoderado_committee(request.user, instance) and ({"es_miembro_comite", "rol_comite"} & set(request.data)):
            raise PermissionDenied("No tiene permisos para editar datos de comite")
        serializer = ApoderadoWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        payload = _detail(ApoderadoDetailSerializer, instance, request)
        return success_response(data=payload, message="Apoderado actualizado")


class ApoderadoBajaUnidadView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        # This scoped lookup prevents an actor from probing guardians outside
        # their readable historical scope; the service is final authority for
        # the selected unit after locks are acquired.
        get_object_or_404(get_accessible_apoderados_qs(request.user, include_inactive=True), pk=pk)
        serializer = ApoderadoBajaUnidadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            guardian, affected_ids, deactivated_ids = deactivate_apoderado_in_unit(
                user=request.user,
                apoderado_id=pk,
                unidad_id=serializer.validated_data["unidad_id"],
                motivo_baja=serializer.validated_data["motivo_baja"],
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return success_response(
            data=ApoderadoDetailSerializer(guardian, context={"request": request}).data,
            meta={
                "unidad_id": serializer.validated_data["unidad_id"],
                "beneficiarios_afectados": affected_ids,
                "beneficiarios_desactivados": deactivated_ids,
            },
            message="Apoderado dado de baja en la unidad seleccionada",
        )


class ApoderadoBeneficiarioListCreateView(_ListResponseMixin, GenericAPIView):
    queryset = ApoderadoBeneficiario.objects.select_related("apoderado__persona", "beneficiario__persona").order_by(
        "beneficiario__persona__apellidos",
        "beneficiario__persona__nombres",
    )

    def get_queryset(self):
        return (
            ApoderadoBeneficiario.objects.select_related(
                "apoderado__persona", "beneficiario__persona", "beneficiario__unidad__rama"
            )
            .filter(beneficiario__in=get_accessible_beneficiarios_qs(self.request.user), activo=True)
            .order_by("beneficiario__persona__apellidos", "beneficiario__persona__nombres")
        )

    def get(self, request):
        queryset = self.get_queryset()

        beneficiario_id = request.query_params.get("beneficiario_id")
        if beneficiario_id:
            queryset = queryset.filter(beneficiario_id=beneficiario_id)

        apoderado_id = request.query_params.get("apoderado_id")
        if apoderado_id:
            queryset = queryset.filter(apoderado_id=apoderado_id)

        return self._list_response(queryset, ApoderadoBeneficiarioListSerializer, context={"request": self.request})

    def post(self, request):
        serializer = ApoderadoBeneficiarioWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = create_apoderado_beneficiario(user=request.user, data=serializer.validated_data)
        payload = ApoderadoBeneficiarioListSerializer(instance, context={"request": request}).data
        return success_response(data=payload, message="Relacion creada", status_code=status.HTTP_201_CREATED)


class ApoderadoBeneficiarioRetrieveUpdateView(GenericAPIView):
    queryset = ApoderadoBeneficiario.objects.select_related("apoderado__persona", "beneficiario__persona")

    def get_queryset(self):
        return ApoderadoBeneficiario.objects.select_related("apoderado__persona", "beneficiario__persona").filter(
            beneficiario__in=get_accessible_beneficiarios_qs(self.request.user), activo=True
        )

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = ApoderadoBeneficiarioListSerializer(instance, context={"request": request})
        return success_response(data=serializer.data)

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if request.data.get("activo") is False:
            baja = ApoderadoBeneficiarioBajaSerializer(data=request.data)
            baja.is_valid(raise_exception=True)
            try:
                instance = deactivate_apoderado_beneficiario(
                    user=request.user, relation_id=pk, motivo_baja=baja.validated_data["motivo_baja"]
                )
            except DjangoValidationError as exc:
                # Services use Django's ValidationError for domain rules;
                # translate it at the HTTP boundary so DRF's envelope handler
                # returns a controlled 400 instead of an uncaught 500.
                details = getattr(exc, "message_dict", None) or getattr(exc, "messages", [str(exc)])
                raise ValidationError(details) from exc
            return success_response(data=ApoderadoBeneficiarioListSerializer(instance, context={"request": request}).data, message="Relacion dada de baja")
        if not can_manage_apoderado_beneficiario(request.user, instance.beneficiario):
            raise PermissionDenied("No tiene permisos para editar esta relacion")
        _reject_immutable_relationships(request, {"apoderado", "beneficiario"})
        serializer = ApoderadoBeneficiarioWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, value in serializer.validated_data.items():
            setattr(instance, field, value)
        instance.full_clean()
        instance._history_user = request.user
        instance.save()
        payload = ApoderadoBeneficiarioListSerializer(instance, context={"request": request}).data
        return success_response(data=payload, message="Relacion actualizada")


class PersonaFotoDownloadView(APIView):
    def get(self, request, pk):
        persona = get_object_or_404(Persona.objects.all(), pk=pk)
        if not can_view_persona_photo(request.user, persona):
            raise PermissionDenied("No tiene permisos para descargar esta foto")
        if not persona.foto:
            raise ValidationError({"foto": "La persona no tiene una foto disponible"})
        return _private_file_response(persona.foto)


class PersonaPortadaDownloadView(APIView):
    """Authenticated download; no generic media URL is exposed."""

    def get(self, request, pk):
        persona = get_object_or_404(Persona.objects.all(), pk=pk)
        if not can_view_persona_portada(request.user, persona):
            raise PermissionDenied("No tiene permisos para descargar esta portada")
        if not persona.portada:
            raise ValidationError({"portada": "La persona no tiene una portada disponible"})
        return _private_file_response(persona.portada)


class AdultoCertificadoDownloadView(_FileWriteThrottleMixin, APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, pk):
        adulto = get_object_or_404(Adulto.objects.select_related("persona"), pk=pk)
        if not can_download_adulto_certificate(request.user, adulto):
            raise PermissionDenied("No tiene permisos para descargar este certificado")
        if not adulto.certificado_inhabilidades:
            raise ValidationError({"certificado_inhabilidades": "El adulto no tiene un certificado disponible"})
        return _private_file_response(adulto.certificado_inhabilidades, attachment=True)

    def patch(self, request, pk):
        adulto = get_object_or_404(Adulto.objects.select_related("persona"), pk=pk)
        if not can_renew_adulto_certificate(request.user, adulto):
            raise PermissionDenied("No tiene permisos para renovar este certificado")
        _reject_unexpected_fields(request, {"certificado_inhabilidades", "certificado_vigencia_hasta"})
        serializer = AdultoCertificadoRenewalSerializer(adulto, data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            adulto = renew_adulto_certificate(user=request.user, adulto=adulto, data=serializer.validated_data)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        payload = _detail(AdultoDetailSerializer, adulto, request)
        return success_response(data=payload, message="Certificado actualizado")
