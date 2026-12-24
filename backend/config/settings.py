import os
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Carga el .env desde la raíz del proyecto
load_dotenv(BASE_DIR / ".env")


def _env_or_file(name, default=None):
    """Read a secret from NAME or NAME_FILE without exposing it in Compose."""
    value = os.getenv(name)
    if value is not None:
        return value

    file_path = os.getenv(f"{name}_FILE")
    if not file_path:
        return default
    try:
        return Path(file_path).read_text(encoding="utf-8").rstrip("\r\n")
    except OSError as exc:
        raise ImproperlyConfigured(f"Unable to read {name}_FILE") from exc

INVITATION_EXPIRY_HOURS = int(os.getenv("INVITATION_EXPIRY_HOURS", "24"))
PASSWORD_RESET_EXPIRY_HOURS = int(os.getenv("PASSWORD_RESET_EXPIRY_HOURS", "1"))
# This is the public frontend route.  The frontend exchanges the token with the
# API; invitation emails must never expose the API confirmation URL as their
# destination. Deployments should set an absolute public frontend URL.
INVITATION_CONFIRMATION_URL = os.getenv(
    "INVITATION_CONFIRMATION_URL", "http://localhost:4000/confirm/"
)
PASSWORD_RESET_URL = os.getenv("PASSWORD_RESET_URL", "http://localhost:4000/reset-password")
INVITATION_EMAIL_SUBJECT = os.getenv("INVITATION_EMAIL_SUBJECT", "Confirma tu cuenta Scout")
PASSWORD_RESET_EMAIL_SUBJECT = os.getenv("PASSWORD_RESET_EMAIL_SUBJECT", "Restablece tu contraseña de SCOUTS-GESTOR")
EMAIL_BACKEND = os.getenv("EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend")
EMAIL_HOST = os.getenv("EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", "25"))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = _env_or_file("EMAIL_HOST_PASSWORD", "")
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "no-reply@scout.local")
# A compact source-controlled logo is embedded with invitation emails. Override
# only when a deployment needs organization-specific branding.
INVITATION_EMAIL_LOGO_PATH = os.getenv(
    "INVITATION_EMAIL_LOGO_PATH", str(BASE_DIR / "backend" / "common" / "assets" / "scout-email-logo.png")
)

def _env_bool(name, default):
    value = os.getenv(name)
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ImproperlyConfigured(f"{name} must be a boolean value")


def _env_list(name, default=""):
    return [value.strip() for value in os.getenv(name, default).split(",") if value.strip()]


EMAIL_USE_TLS = _env_bool("EMAIL_USE_TLS", False)
EMAIL_USE_SSL = _env_bool("EMAIL_USE_SSL", False)


# Development remains opt-in by default, but production must explicitly supply
# both a secret and allowed hosts. Never reuse the development fallback in a
# deployment with DEBUG disabled.
DEBUG = _env_bool("DJANGO_DEBUG", True)
from urllib.parse import urlparse

_invitation_url = urlparse(INVITATION_CONFIRMATION_URL)
if not _invitation_url.scheme or not _invitation_url.netloc or not _invitation_url.path.rstrip("/").endswith("/confirm"):
    raise ImproperlyConfigured("INVITATION_CONFIRMATION_URL debe ser una URL absoluta con ruta /confirm/")
if not DEBUG and _invitation_url.scheme != "https":
    raise ImproperlyConfigured("INVITATION_CONFIRMATION_URL debe usar HTTPS en producción")
_reset_url = urlparse(PASSWORD_RESET_URL)
if not _reset_url.scheme or not _reset_url.netloc or not _reset_url.path.rstrip("/").endswith("reset-password"):
    raise ImproperlyConfigured("PASSWORD_RESET_URL debe ser una URL absoluta con ruta /reset-password")
if not DEBUG and _reset_url.scheme != "https":
    raise ImproperlyConfigured("PASSWORD_RESET_URL debe usar HTTPS en producción")
if EMAIL_USE_TLS and EMAIL_USE_SSL:
    raise ImproperlyConfigured("EMAIL_USE_TLS y EMAIL_USE_SSL no pueden estar activos simultáneamente")
if not DEBUG and EMAIL_BACKEND.endswith("smtp.EmailBackend") and not (EMAIL_USE_TLS or EMAIL_USE_SSL):
    raise ImproperlyConfigured("El SMTP de producción debe usar TLS o SSL")
SECRET_KEY = _env_or_file("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "django-insecure-development-key-not-for-production"
    else:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY is required when DJANGO_DEBUG is false")

ALLOWED_HOSTS = _env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1" if DEBUG else "")
if not DEBUG and not ALLOWED_HOSTS:
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS is required when DJANGO_DEBUG is false")

# Browser access is opt-in. The Vite development proxy does not need CORS.
CORS_ALLOWED_ORIGINS = _env_list("DJANGO_CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = False
CSRF_TRUSTED_ORIGINS = _env_list("DJANGO_CSRF_TRUSTED_ORIGINS")

# HTTPS is enabled by default in production. Set DJANGO_SECURE_PROXY_SSL_HEADER
# only when the application is reachable exclusively through a trusted proxy
# that overwrites X-Forwarded-Proto.
SECURE_SSL_REDIRECT = _env_bool("DJANGO_SECURE_SSL_REDIRECT", not DEBUG)
if _env_bool("DJANGO_SECURE_PROXY_SSL_HEADER", False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SECURE_HSTS_SECONDS = 0 if DEBUG else int(os.getenv("DJANGO_SECURE_HSTS_SECONDS", "31536000"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = _env_bool("DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS", False)
SECURE_HSTS_PRELOAD = _env_bool("DJANGO_SECURE_HSTS_PRELOAD", False)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "simple_history",
    "api",
    "common",
    "catalogos",
    "organizacion",
    "personas",
    "salud",
    "unidades",
    "formacion",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "simple_history.middleware.HistoryRequestMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

if os.getenv("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB"),
            "USER": os.getenv("POSTGRES_USER", "postgres"),
            "PASSWORD": _env_or_file("POSTGRES_PASSWORD", "postgres"),
            "HOST": os.getenv("POSTGRES_HOST", "localhost"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }
else:
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "db.sqlite3"}}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "es-cl"
TIME_ZONE = "America/Santiago"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = Path(os.getenv("DJANGO_STATIC_ROOT", BASE_DIR / "staticfiles"))
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(os.getenv("DJANGO_PRIVATE_MEDIA_ROOT", BASE_DIR / "media"))

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "api.v1.auth.authentication.PasswordEpochJWTAuthentication",
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_VERSIONING_CLASS": "rest_framework.versioning.NamespaceVersioning",
    "DEFAULT_VERSION": "v1",
    "ALLOWED_VERSIONS": ("v1",),
    "EXCEPTION_HANDLER": "api.v1.exceptions.custom_exception_handler",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_THROTTLE_RATES": {
        "auth": "120/min",
        "auth_refresh": "120/min",
        "unit_image_upload": "10/hour",
        "private_file_download": "60/min",
        "invitation_confirm": "10/hour",
        "invitation_send": os.getenv("INVITATION_SEND_RATE", "10/hour"),
        "password_reset_request": os.getenv("PASSWORD_RESET_REQUEST_RATE", "5/hour"),
        "password_reset_confirm": os.getenv("PASSWORD_RESET_CONFIRM_RATE", "10/hour"),
        "password_change": os.getenv("PASSWORD_CHANGE_RATE", "5/hour"),
        "file_upload": "20/hour",
        "medical_record_read": os.getenv("MEDICAL_RECORD_READ_RATE", "60/hour"),
        "medical_record_write": os.getenv("MEDICAL_RECORD_WRITE_RATE", "20/hour"),
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=1),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
