"""Transactional email composition shared by domain services."""
from email.mime.image import MIMEImage
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils.html import escape
from django.utils.timezone import localtime


LOGO_CONTENT_ID = "scout-gestor-logo"
DEFAULT_LOGO_PATH = Path(__file__).resolve().parent / "assets" / "scout-email-logo.png"


def _attach_invitation_logo(message: EmailMultiAlternatives) -> bool:
    """Embed the logo so recipients do not depend on a local or public asset URL."""
    logo_path = Path(getattr(settings, "INVITATION_EMAIL_LOGO_PATH", DEFAULT_LOGO_PATH))
    if not logo_path.is_file():
        return False

    image = MIMEImage(logo_path.read_bytes(), _subtype="png")
    image.add_header("Content-ID", f"<{LOGO_CONTENT_ID}>")
    image.add_header("Content-Disposition", "inline", filename="scout-gestor-logo.png")
    message.attach(image)
    return True


def send_account_invitation(*, recipient, name, confirmation_url, expires_at):
    """Send an accessible, mail-client-compatible account activation message."""
    subject = getattr(settings, "INVITATION_EMAIL_SUBJECT", "Activa tu cuenta SCOUTS-GESTOR")
    recipient_name = escape(name.strip() or "integrante scout")
    safe_url = escape(confirmation_url)
    expires_text = localtime(expires_at).strftime("%d/%m/%Y a las %H:%M %Z")
    safe_expiry = escape(expires_text)
    text = (
        f"Hola {name},\n\n"
        "Te damos la bienvenida a SCOUTS-GESTOR del Grupo Guías y Scouts We Lemu.\n"
        "Crea tu contraseña y activa tu cuenta en el siguiente enlace:\n"
        f"{confirmation_url}\n\n"
        f"Este enlace vence el {expires_text}.\n\n"
        "Si no esperabas esta invitación, puedes ignorar este correo."
    )

    html = f"""<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <title>{escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f7f1;color:#18351f;font-family:Montserrat,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Crea tu contraseña para activar tu cuenta de SCOUTS-GESTOR.&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f3f7f1;">
    <tr><td align="center" style="padding:32px 16px 48px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
        <tr>
          <td align="center" style="padding:0 0 22px;">
            <img src="cid:{LOGO_CONTENT_ID}" width="104" height="104" alt="Grupo Guías y Scouts We Lemu" style="display:block;width:104px;height:104px;border:0;outline:none;text-decoration:none;">
          </td>
        </tr>
        <tr>
          <td style="overflow:hidden;border-radius:24px;background:#ffffff;box-shadow:0 18px 45px rgba(15,35,20,.14);">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr><td style="padding:28px 40px;background:#173b22;color:#ffffff;">
                <p style="margin:0 0 8px;color:#b8e0ba;font-size:12px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">Gestión scout</p>
                <p style="margin:0;font-size:23px;font-weight:700;line-height:1.3;">Grupo Guías y Scouts We Lemu</p>
              </td></tr>
              <tr><td style="padding:40px;color:#28432e;font-family:Arial,sans-serif;font-size:16px;line-height:1.65;">
                <h1 style="margin:0 0 18px;color:#173b22;font-family:Montserrat,Arial,sans-serif;font-size:28px;line-height:1.22;">Bienvenida/o, {recipient_name}</h1>
                <p style="margin:0 0 20px;">Tu registro en <strong>SCOUTS-GESTOR</strong> está listo. Crea una contraseña para activar tu cuenta y comenzar a participar de la gestión del grupo.</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0;">
                  <tr><td style="border-radius:10px;background:#1b5e20;">
                    <a href="{safe_url}" style="display:inline-block;padding:15px 22px;border-radius:10px;color:#ffffff;font-family:Montserrat,Arial,sans-serif;font-size:16px;font-weight:700;line-height:1;text-decoration:none;">Crear contraseña y activar cuenta&nbsp;&nbsp;→</a>
                  </td></tr>
                </table>
                <p style="margin:0 0 26px;padding:14px 16px;border-left:4px solid #6caf70;background:#edf6ec;color:#315238;font-size:14px;line-height:1.55;"><strong>Importante:</strong> este enlace vence el {safe_expiry} y solo puede utilizarse una vez.</p>
              </td></tr>
              <tr><td style="padding:24px 40px;border-top:1px solid #dce8dc;background:#f8fbf7;color:#58705d;font-family:Arial,sans-serif;font-size:13px;line-height:1.55;">
                <p style="margin:0;">Si no esperabas esta invitación, puedes ignorar este correo con tranquilidad.</p>
              </td></tr>
            </table>
          </td>
        </tr>
        <tr><td align="center" style="padding:22px 24px 0;color:#58705d;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;">SCOUTS-GESTOR · Grupo Guías y Scouts We Lemu</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""
    message = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [recipient])
    message.attach_alternative(html, "text/html")
    _attach_invitation_logo(message)
    message.send(fail_silently=False)


def send_password_reset(*, recipient, name, reset_url, expires_at):
    """Send a reset message with the same inline branding as invitations."""
    subject = getattr(settings, "PASSWORD_RESET_EMAIL_SUBJECT", "Restablece tu contraseña de SCOUTS-GESTOR")
    recipient_name = escape(name.strip() or "integrante scout")
    safe_url = escape(reset_url)
    expires_text = localtime(expires_at).strftime("%d/%m/%Y a las %H:%M %Z")
    text = (f"Hola {name},\n\nRecibimos una solicitud para restablecer tu contraseña de SCOUTS-GESTOR.\n"
            f"Usa este enlace para definir una nueva contraseña:\n{reset_url}\n\n"
            f"Este enlace vence el {expires_text} y solo puede utilizarse una vez.\n"
            "Si no solicitaste este cambio, puedes ignorar este correo.")
    html = f'''<!doctype html><html lang="es"><body style="margin:0;padding:32px;background:#f3f7f1;color:#18351f;font-family:Arial,sans-serif;">
<table role="presentation" width="600" align="center" style="max-width:100%;background:#fff;border-radius:20px;padding:32px"><tr><td align="center">
<img src="cid:{LOGO_CONTENT_ID}" width="104" height="104" alt="Grupo Guías y Scouts We Lemu"><h1>Restablece tu contraseña</h1>
<p>Hola {recipient_name}. Recibimos una solicitud para restablecer tu contraseña de <strong>SCOUTS-GESTOR</strong>.</p>
<p><a href="{safe_url}" style="display:inline-block;padding:15px 22px;background:#1b5e20;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold">Definir nueva contraseña →</a></p>
<p>Este enlace vence el {escape(expires_text)} y solo puede utilizarse una vez.</p>
<p>Si no solicitaste este cambio, puedes ignorar este correo.</p></td></tr></table></body></html>'''
    message = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [recipient])
    message.attach_alternative(html, "text/html")
    _attach_invitation_logo(message)
    message.send(fail_silently=False)
