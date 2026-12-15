"""Strict, bounded validation of confidential medical attachments."""

import io
import re
from pathlib import PurePath

from django.core.exceptions import ValidationError
from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_ADJUNTO_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
MAX_IMAGE_DIMENSION = 8_000
ALLOWED_FILES = {
    ".pdf": ("application/pdf", "PDF"),
    ".jpg": ("image/jpeg", "JPEG"),
    ".jpeg": ("image/jpeg", "JPEG"),
    ".png": ("image/png", "PNG"),
    ".webp": ("image/webp", "WEBP"),
}


def validate_adjunto(upload):
    """Return sanitized display name, content type and bounded bytes; never trust client MIME/size."""
    original = getattr(upload, "name", "").replace("\\", "/").split("/")[-1]
    name = re.sub(r"[^\w .()-]", "_", original, flags=re.UNICODE).strip(" .")
    if not name or len(name) > 180 or not PurePath(name).suffix.lower() in ALLOWED_FILES:
        raise ValidationError({"archivo": "El archivo debe ser PDF, JPG, PNG o WebP y tener un nombre válido."})
    mime, image_format = ALLOWED_FILES[PurePath(name).suffix.lower()]
    if getattr(upload, "content_type", None) not in (None, mime):
        raise ValidationError({"archivo": "El tipo declarado no coincide con el archivo."})
    try:
        upload.seek(0)
        content = upload.read(MAX_ADJUNTO_BYTES + 1)
        upload.seek(0)
    except (AttributeError, OSError, ValueError) as exc:
        raise ValidationError({"archivo": "No fue posible validar el archivo."}) from exc
    if not content or len(content) > MAX_ADJUNTO_BYTES:
        raise ValidationError({"archivo": "El archivo debe tener contenido y no superar 5 MB."})

    if mime == "application/pdf":
        if not content.startswith(b"%PDF-") or b"%%EOF" not in content[-1024:]:
            raise ValidationError({"archivo": "El archivo no contiene un PDF válido."})
        try:
            reader = PdfReader(io.BytesIO(content), strict=True)
            if not reader.pages:
                raise ValueError("PDF sin páginas")
            root = reader.trailer["/Root"]
            if any(key in root for key in ("/OpenAction", "/AA")):
                raise ValueError("PDF con acciones activas")
            names = root.get("/Names")
            if names and any(key in names.get_object() for key in ("/JavaScript", "/EmbeddedFiles")):
                raise ValueError("PDF con contenido activo")
        except (PdfReadError, ValueError, KeyError, TypeError, OSError, IndexError) as exc:
            raise ValidationError({"archivo": "El archivo no contiene un PDF permitido."}) from exc
    else:
        try:
            with Image.open(io.BytesIO(content)) as image:
                if image.format != image_format:
                    raise ValueError("Formato de imagen no coincidente")
                width, height = image.size
                if width > MAX_IMAGE_DIMENSION or height > MAX_IMAGE_DIMENSION or width * height > MAX_IMAGE_PIXELS:
                    raise ValueError("Dimensiones no permitidas")
                image.verify()
        except (Image.DecompressionBombError, UnidentifiedImageError, ValueError, OSError) as exc:
            raise ValidationError({"archivo": "El archivo no contiene una imagen permitida."}) from exc
    return name, mime, content
