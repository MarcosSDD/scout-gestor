from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.base import ContentFile
from django.core.management import call_command
from django.test import TestCase, override_settings

from api.tests_salud import MedicalFixture
from api.tests_salud_adjuntos import pdf_upload
from salud.models import FichaMedicaAdjunto
from salud.services import _publish_ficha_medica_adjunto, add_ficha_medica_adjunto
from salud.storage_recovery import inspect_ficha_medica_storage


class FichaMedicaStorageRecoveryTests(MedicalFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.directory = TemporaryDirectory(
            prefix="fm-recovery-",
            dir="/tmp/opencode" if Path("/tmp/opencode").is_dir() else None,
        )
        self.addCleanup(self.directory.cleanup)
        self.override = override_settings(MEDIA_ROOT=self.directory.name)
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.client.force_authenticate(self.staff)
        self.ficha_id = self.client.post(self._url(), self.payload(), format="json").data["data"]["id"]

    def test_unrun_commit_callback_is_recoverable_and_idempotent(self):
        with self.captureOnCommitCallbacks(execute=False):
            adjunto = add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload()
            )
        self.assertEqual(adjunto.estado_publicacion, "PENDIENTE")
        self.assertEqual(inspect_ficha_medica_storage()["pending"], 1)
        self.assertTrue(_publish_ficha_medica_adjunto(adjunto.pk))
        self.assertTrue(_publish_ficha_medica_adjunto(adjunto.pk))
        refreshed = FichaMedicaAdjunto.objects.get(pk=adjunto.pk)
        self.assertEqual(refreshed.estado_publicacion, "PUBLICADO")
        self.assertTrue(refreshed.archivo.storage.exists(refreshed.archivo.name))
        self.assertEqual(inspect_ficha_medica_storage()["pending"], 0)

    def test_read_only_reconciliation_reports_corrupt_and_orphan_without_mutating(self):
        with self.captureOnCommitCallbacks(execute=True):
            adjunto = add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload()
            )
        storage = adjunto.archivo.storage
        with storage.open(adjunto.archivo.name, "wb") as target:
            target.write(b"corrupto")
        orphan = "salud/fichas-medicas/orphan.pdf"
        storage.save(orphan, ContentFile(b"orphan"))
        before = FichaMedicaAdjunto.objects.count()
        result = inspect_ficha_medica_storage()
        self.assertEqual(result["corrupt"], [adjunto.pk])
        self.assertEqual(result["orphans"], 1)
        self.assertEqual(FichaMedicaAdjunto.objects.count(), before)
        self.assertTrue(storage.exists(orphan))

    def test_corrupt_final_write_keeps_payload_pending(self):
        with self.captureOnCommitCallbacks(execute=False):
            adjunto = add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload()
            )
        storage = adjunto.archivo.storage
        original_save = storage.save

        def corrupt_final(name, content):
            data = content.read()
            if name == adjunto.archivo.name:
                with open(storage.path(name), "wb") as target:
                    target.write(data[:12])
                return name
            return original_save(name, ContentFile(data))

        with patch.object(storage, "save", side_effect=corrupt_final):
            with self.assertRaises(Exception):
                _publish_ficha_medica_adjunto(adjunto.pk)
        refreshed = FichaMedicaAdjunto.objects.get(pk=adjunto.pk)
        self.assertEqual(refreshed.estado_publicacion, "PENDIENTE")
        self.assertIsNotNone(refreshed.contenido_pendiente)

    def test_recovery_failure_isolated_to_one_pending_row(self):
        with self.captureOnCommitCallbacks(execute=False):
            first = add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload()
            )
            second = add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="SEGURO", upload=pdf_upload(name="seguro.pdf")
            )

        def publish_one_at_a_time(pk):
            if pk == first.pk:
                raise OSError("simulated storage failure")
            return _publish_ficha_medica_adjunto(pk)

        with patch("salud.storage_recovery._publish_ficha_medica_adjunto", side_effect=publish_one_at_a_time):
            result = inspect_ficha_medica_storage(recover=True)
        self.assertEqual(result["failed"], [first.pk])
        self.assertEqual(result["failure_count"], 1)
        self.assertEqual(result["repaired"], 1)
        self.assertEqual(
            FichaMedicaAdjunto.objects.filter(estado_publicacion="PENDIENTE").values_list("pk", flat=True).get(),
            first.pk,
        )

    def test_management_command_defaults_to_read_only(self):
        with self.captureOnCommitCallbacks(execute=False):
            add_ficha_medica_adjunto(
                user=self.staff, ficha_id=self.ficha_id, tipo="RECETA", upload=pdf_upload()
            )
        from io import StringIO
        output = StringIO()
        call_command("reconcile_ficha_medica_storage", stdout=output)
        self.assertIn("modo=read_only", output.getvalue())
        self.assertEqual(FichaMedicaAdjunto.objects.filter(estado_publicacion="PENDIENTE").count(), 1)
