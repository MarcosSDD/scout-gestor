"""Reconciliation helpers for private medical attachment publication."""

from hashlib import sha256

from salud.models import FichaMedicaAdjunto
from salud.services import _publish_ficha_medica_adjunto


def _file_status(adjunto, name):
    storage = adjunto.archivo.storage
    if not name:
        return "missing"
    try:
        if not storage.exists(name):
            return "missing"
        with storage.open(name, "rb") as source:
            digest = sha256()
            total = 0
            while chunk := source.read(1024 * 1024):
                total += len(chunk)
                digest.update(chunk)
    except (OSError, ValueError, NotImplementedError):
        return "inaccessible"
    return "valid" if total == adjunto.tamano and digest.hexdigest() == adjunto.sha256 else "corrupt"


def _storage_names(storage, prefix):
    """Yield keys below prefix using only the storage's public listdir API."""
    directories, files = storage.listdir(prefix)
    for name in files:
        yield f"{prefix.rstrip('/')}/{name}"
    for directory in directories:
        yield from _storage_names(storage, f"{prefix.rstrip('/')}/{directory}")


def inspect_ficha_medica_storage(*, recover=False, limit=None):
    """Return non-sensitive counts/references and optionally retry pending rows."""
    if limit is not None and limit <= 0:
        raise ValueError("limit must be positive")
    pending = list(FichaMedicaAdjunto.objects.filter(
        estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PENDIENTE,
    ).order_by("pk")[:limit] if limit else FichaMedicaAdjunto.objects.filter(
        estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PENDIENTE,
    ).order_by("pk"))
    repaired = 0
    failed = []
    if recover:
        for adjunto in pending:
            try:
                if _publish_ficha_medica_adjunto(adjunto.pk):
                    repaired += 1
            except Exception:
                # A single backend/storage failure must not prevent other
                # independent pending records from being retried. Do not
                # expose exception text, paths, or payload details.
                failed.append(adjunto.pk)
    missing = []
    corrupt = []
    inaccessible = []
    for adjunto in FichaMedicaAdjunto.objects.filter(
        estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO,
    ).order_by("pk"):
        status = _file_status(adjunto, adjunto.archivo.name)
        if status == "missing":
            missing.append(adjunto.pk)
        elif status == "corrupt":
            corrupt.append(adjunto.pk)
        elif status == "inaccessible":
            inaccessible.append(adjunto.pk)

    referenced = set(FichaMedicaAdjunto.objects.values_list("archivo", flat=True))
    orphan_count = 0
    storage = FichaMedicaAdjunto._meta.get_field("archivo").storage
    storage_inaccessible = False
    try:
        for name in _storage_names(storage, "salud/fichas-medicas"):
            if name not in referenced:
                orphan_count += 1
    except (OSError, ValueError, NotImplementedError):
        storage_inaccessible = True
    return {
        "pending": FichaMedicaAdjunto.objects.filter(
            estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PENDIENTE,
        ).count(),
        "repaired": repaired,
        "failed": failed,
        "failure_count": len(failed),
        "missing": missing,
        "corrupt": corrupt,
        "inaccessible": inaccessible,
        "storage_inaccessible": storage_inaccessible,
        "orphans": orphan_count,
    }
