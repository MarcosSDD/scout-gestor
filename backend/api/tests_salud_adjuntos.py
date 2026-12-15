import io
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image
from pypdf import PdfWriter
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from api.tests_salud import MedicalFixture
from personas.models import Apoderado, ApoderadoBeneficiario, Parentesco, Persona, SexoPersona
from salud.models import EventoAuditoriaFichaMedica, FichaMedica, FichaMedicaAdjunto
from salud.services import AdjuntoStorageFailure, add_ficha_medica_adjunto
from unidades.models import RolAdultoUnidad


def pdf_upload(*, name="receta.pdf", content_type="application/pdf"):
    buffer = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    writer.write(buffer)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


def image_upload(*, name="control.png", content_type="image/png"):
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


class FichaMedicaAdjuntosTests(MedicalFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.directory = TemporaryDirectory(prefix="fm04-", dir="/tmp/opencode" if Path("/tmp/opencode").is_dir() else None)
        self.addCleanup(self.directory.cleanup)
        settings_override = override_settings(MEDIA_ROOT=self.directory.name)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.client.force_authenticate(self.staff)
        self.ficha_id = self.client.post(self._url(), self.payload(), format="json").data["data"]["id"]
        self.url = f"/api/v1/salud/fichas-medicas/{self.ficha_id}/adjuntos/"

    def _upload(self, *, file=None, tipo="RECETA"):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(
                self.url, {"tipo": tipo, "archivo": file or pdf_upload()}, format="multipart"
            )

    def test_upload_list_and_authenticated_download_are_private_and_audited(self):
        uploaded = self._upload()
        self.assertEqual(uploaded.status_code, 201, uploaded.data)
        metadata = uploaded.data["data"]
        self.assertEqual(uploaded["Cache-Control"], "private, no-store")
        self.assertEqual(set(metadata), {"id", "tipo", "nombre_original", "tamano", "mime_type", "created_at"})
        self.assertNotIn("archivo", str(metadata))
        self.assertNotIn("sha256", str(metadata))
        adjunto = FichaMedicaAdjunto.objects.get(pk=metadata["id"])
        self.assertTrue(adjunto.archivo.storage.exists(adjunto.archivo.name))
        self.assertTrue(adjunto.archivo.name.startswith("salud/fichas-medicas/"))
        self.assertEqual(len(adjunto.sha256), 64)
        self.assertEqual(adjunto.cargado_por, self.staff)
        listed = self.client.get(self.url)
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["data"], [metadata])
        self.assertEqual(listed["Cache-Control"], "private, no-store")
        self.assertNotIn("adjuntos", str(self.client.get(self._url()).data["data"]))
        download = self.client.get(f"{self.url}{adjunto.pk}/descarga/")
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download["Cache-Control"], "private, no-store")
        self.assertEqual(download["X-Content-Type-Options"], "nosniff")
        self.assertEqual(download["Content-Type"], "application/pdf")
        self.assertIn("attachment", download["Content-Disposition"])
        self.assertIn("receta.pdf", download["Content-Disposition"])
        self.assertTrue(b"".join(download.streaming_content).startswith(b"%PDF-"))
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(ficha_id=self.ficha_id, tipo="CARGA_ADJUNTO").count(), 1)
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(ficha_id=self.ficha_id, tipo="DESCARGA_ADJUNTO").count(), 1)

    def test_image_upload_is_checked_by_decoded_format(self):
        result = self._upload(file=image_upload(), tipo="CARNET_CONTROL")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["data"]["mime_type"], "image/png")

    def test_metadata_list_is_paginated_and_never_exposes_internal_file_paths(self):
        FichaMedicaAdjunto.objects.bulk_create([
            FichaMedicaAdjunto(
                ficha_id=self.ficha_id, tipo="OTRO", nombre_original=f"documento-{index}.pdf",
                archivo=f"salud/fichas-medicas/private-{index}.pdf", tamano=10,
                mime_type="application/pdf", sha256="a" * 64, cargado_por=self.staff,
            ) for index in range(21)
        ])
        first = self.client.get(self.url)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(len(first.data["data"]), 20)
        self.assertEqual(first.data["meta"]["count"], 21)
        self.assertIsNotNone(first.data["meta"]["next"])
        second = self.client.get(self.url, {"page": 2})
        self.assertEqual(len(second.data["data"]), 1)
        self.assertNotIn("archivo", str(second.data["data"]))
        self.assertNotIn("sha256", str(second.data["data"]))

    def test_assistant_and_group_representative_can_upload_in_their_scope(self):
        assistant = self._leader("medical-assistant-upload", RolAdultoUnidad.ASISTENTE)
        self.client.force_authenticate(assistant)
        self.assertEqual(self._upload(file=image_upload(), tipo="OTRO").status_code, 201)
        self.client.force_authenticate(self.staff)
        other = self.client.post(self._url(self.other_beneficiary), self.payload(), format="json").data["data"]["id"]
        representative = self._leader("medical-group-upload", RolAdultoUnidad.COLABORADOR, representative=True)
        self.client.force_authenticate(representative)
        with self.captureOnCommitCallbacks(execute=True):
            result = self.client.post(
                f"/api/v1/salud/fichas-medicas/{other}/adjuntos/",
                {"tipo": "SEGURO", "archivo": pdf_upload()}, format="multipart",
            )
        self.assertEqual(result.status_code, 201, result.data)

    def test_rejects_invalid_content_size_mime_type_active_pdf_and_privileged_fields(self):
        bad = (
            SimpleUploadedFile("script.svg", b"<svg/onload=alert(1)>", content_type="image/svg+xml"),
            SimpleUploadedFile("falso.pdf", b"%PDF-1.7\n<html>%%EOF", content_type="application/pdf"),
            SimpleUploadedFile("falso.png", b"<html>no image</html>", content_type="image/png"),
            SimpleUploadedFile("grande.pdf", b"x" * (5 * 1024 * 1024 + 1), content_type="application/pdf"),
            pdf_upload(content_type="text/html"),
            image_upload(name="control.jpg", content_type="image/jpeg"),
        )
        for upload in bad:
            with self.subTest(name=upload.name):
                response = self._upload(file=upload)
                self.assertEqual(response.status_code, 400, response.data)
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.add_js("app.alert('not allowed')")
        buffer = io.BytesIO()
        writer.write(buffer)
        self.assertEqual(self._upload(file=SimpleUploadedFile("active.pdf", buffer.getvalue(), content_type="application/pdf")).status_code, 400)
        response = self.client.post(
            self.url, {"tipo": "RECETA", "archivo": pdf_upload(), "ficha": self.ficha_id, "sha256": "fake"}, format="multipart"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("ficha", response.data["error"]["details"])
        self.assertEqual(FichaMedicaAdjunto.objects.count(), 0)

    def test_denies_cross_unit_guardian_collaborator_and_revoked_scope(self):
        uploaded = self._upload()
        self.assertEqual(uploaded.status_code, 201)
        adjunto_id = uploaded.data["data"]["id"]
        download_url = f"{self.url}{adjunto_id}/descarga/"
        for user in (
            self._leader("medical-outsider", RolAdultoUnidad.ASISTENTE, unit=self.other_unit),
            self._leader("medical-collaborator", RolAdultoUnidad.COLABORADOR),
            self._leader("medical-expired", RolAdultoUnidad.ASISTENTE, valid_certificate=False),
        ):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                self.assertEqual(self.client.get(self.url).status_code, 404)
                self.assertEqual(self.client.post(self.url, {"tipo": "RECETA", "archivo": pdf_upload()}, format="multipart").status_code, 404)
                self.assertEqual(self.client.get(download_url).status_code, 404)
        guardian_person = Persona.objects.create(
            rut="34567890-7", nombres="Apoderada", apellidos="Salud", fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        guardian = Apoderado.objects.create(persona=guardian_person)
        ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=self.beneficiary, parentesco=Parentesco.MADRE)
        guardian_user = get_user_model().objects.create_user("guardian-file", password="pass")
        guardian_person.usuario = guardian_user
        guardian_person.save()
        self.client.force_authenticate(guardian_user)
        self.assertEqual(self.client.get(download_url).status_code, 404)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(download_url).status_code, (401, 403))
        holder = self._leader("medical-holder", RolAdultoUnidad.ASISTENTE)
        self.client.force_authenticate(holder)
        self.assertEqual(self.client.get(download_url).status_code, 200)
        self.beneficiary.unidad = self.other_unit
        self.beneficiary.rama_actual = self.other_unit.rama
        self.beneficiary.save()
        self.assertEqual(self.client.get(download_url).status_code, 404)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(ficha_id=self.ficha_id, tipo="DESCARGA_ADJUNTO").count(), 1)

    def test_download_requires_matching_parent_and_non_archived_resources(self):
        adjunto_id = self._upload().data["data"]["id"]
        other_id = self.client.post(self._url(), self.payload(), format="json").data["data"]["id"]
        self.assertEqual(self.client.get(f"/api/v1/salud/fichas-medicas/{other_id}/adjuntos/{adjunto_id}/descarga/").status_code, 404)
        FichaMedicaAdjunto.objects.filter(pk=adjunto_id).update(archivada_at=timezone.now())
        self.assertEqual(self.client.get(f"{self.url}{adjunto_id}/descarga/").status_code, 404)
        FichaMedica.objects.filter(pk=self.ficha_id).update(archivada_at=timezone.now())
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.url, {"tipo": "RECETA", "archivo": pdf_upload()}, format="multipart").status_code, 404)

    def test_jwt_download_requires_an_authorized_account(self):
        adjunto_id = self._upload().data["data"]["id"]
        url = f"{self.url}{adjunto_id}/descarga/"
        jwt_client = APIClient()
        self.assertEqual(jwt_client.get(url).status_code, 401)
        jwt_client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.staff).access_token}")
        response = jwt_client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_outer_rollback_never_publishes_bytes_or_metadata(self):
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            with self.assertRaisesRegex(RuntimeError, "revertido"):
                with transaction.atomic():
                    add_ficha_medica_adjunto(user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload())
                    raise RuntimeError("revertido")
        self.assertEqual(callbacks, [])
        self.assertEqual(FichaMedicaAdjunto.objects.count(), 0)
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(tipo="CARGA_ADJUNTO").count(), 0)
        self.assertEqual(list(Path(self.directory.name).rglob("*.*")), [])


    def test_storage_failure_leaves_recoverable_metadata_without_partial_file(self):
        storage = FichaMedicaAdjunto._meta.get_field("archivo").storage

        def partial_save(name, content):
            Path(storage.path(name)).parent.mkdir(parents=True, exist_ok=True)
            with open(storage.path(name), "wb") as target:
                target.write(content.read(12))
            raise OSError("private storage unavailable")

        # The DB payload remains available for a later reconciliation attempt.
        with patch.object(storage, "save", side_effect=partial_save):
            with self.assertRaises(AdjuntoStorageFailure):
                with self.captureOnCommitCallbacks(execute=True):
                    add_ficha_medica_adjunto(user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload())
        pending = FichaMedicaAdjunto.objects.get()
        self.assertEqual(pending.estado_publicacion, FichaMedicaAdjunto.EstadoPublicacion.PENDIENTE)
        self.assertIsNotNone(pending.contenido_pendiente)
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(tipo="CARGA_ADJUNTO").count(), 0)
        self.assertEqual(list(Path(self.directory.name).rglob("*.*")), [])


class FichaMedicaAdjuntosCommitTests(MedicalFixture, TransactionTestCase):
    """Exercise real commit callbacks; TestCase normally suppresses them."""

    def setUp(self):
        super().setUp()
        self.directory = TemporaryDirectory(prefix="fm04-commit-", dir="/tmp/opencode" if Path("/tmp/opencode").is_dir() else None)
        self.addCleanup(self.directory.cleanup)
        settings_override = override_settings(MEDIA_ROOT=self.directory.name)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.client.force_authenticate(self.staff)
        ficha_id = self.client.post(self._url(), self.payload(), format="json").data["data"]["id"]
        self.url = f"/api/v1/salud/fichas-medicas/{ficha_id}/adjuntos/"

    def test_success_is_readable_after_response_and_storage_failure_is_compensated(self):
        response = self.client.post(self.url, {"tipo": "SEGURO", "archivo": pdf_upload()}, format="multipart")
        self.assertEqual(response.status_code, 201, response.data)
        attached = FichaMedicaAdjunto.objects.get(pk=response.data["data"]["id"])
        self.assertTrue(attached.archivo.storage.exists(attached.archivo.name))
        self.assertEqual(self.client.get(f"{self.url}{attached.pk}/descarga/").status_code, 200)
        storage = attached.archivo.storage
        with patch.object(storage, "save", side_effect=OSError("simulated storage failure")):
            rejected = self.client.post(self.url, {"tipo": "RECETA", "archivo": pdf_upload()}, format="multipart")
        self.assertEqual(rejected.status_code, 503, rejected.data)
        self.assertEqual(rejected.data["error"]["code"], "attachment_storage_unavailable")
        self.assertEqual(FichaMedicaAdjunto.objects.filter(estado_publicacion="PUBLICADO").count(), 1)
        pending = FichaMedicaAdjunto.objects.get(estado_publicacion="PENDIENTE")
        self.assertIsNotNone(pending.contenido_pendiente)
        self.assertEqual(EventoAuditoriaFichaMedica.objects.filter(tipo="CARGA_ADJUNTO").count(), 1)
