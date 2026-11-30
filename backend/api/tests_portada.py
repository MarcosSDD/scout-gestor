from io import BytesIO

from django.test import SimpleTestCase
from PIL import Image
from api.v1.personas.serializers import (
    AltaApoderadoSerializer,
    AdultoEdicionSerializer,
    BeneficiarioEdicionSerializer,
)


def image_file(name="cover.png"):
    stream = BytesIO()
    Image.new("RGB", (2, 2), "green").save(stream, format="PNG")
    stream.seek(0)
    from django.core.files.uploadedfile import SimpleUploadedFile
    return SimpleUploadedFile(name, stream.read(), content_type="image/png")


class PortadaContractTests(SimpleTestCase):
    def test_beneficiary_restore_and_upload_are_mutually_exclusive(self):
        serializer = BeneficiarioEdicionSerializer(data={
            "persona": {"portada": image_file(), "restaurar_portada": True},
        })
        self.assertFalse(serializer.is_valid())
        self.assertIn("portada", serializer.errors["persona"])

    def test_adult_restore_and_upload_are_mutually_exclusive(self):
        serializer = AdultoEdicionSerializer(data={
            "persona": {"foto": image_file("profile.png"), "restaurar_foto": True},
        })
        self.assertFalse(serializer.is_valid())
        self.assertIn("foto", serializer.errors["persona"])

    def test_guardian_contract_does_not_accept_portada(self):
        serializer = AltaApoderadoSerializer(data={"portada": image_file()})
        self.assertFalse(serializer.is_valid())
        self.assertIn("portada", serializer.errors)
