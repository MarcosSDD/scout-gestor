from django.core.exceptions import PermissionDenied as DjangoPermissionDenied, ValidationError as DjangoValidationError
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle

from api.v1.access import get_medical_scope_beneficiarios_qs
from api.v1.responses import success_response
from api.v1.salud.permissions import HasMedicalScope
from api.v1.salud.serializers import FichaMedicaAdjuntoSerializer, FichaMedicaAdjuntoUploadSerializer, FichaMedicaCreateSerializer, FichaMedicaDetailSerializer, FichaMedicaListSerializer, FichaMedicaUpdateSerializer
from salud.selectors import get_accessible_fichas_medicas_qs
from salud.services import add_ficha_medica_adjunto, create_ficha_medica, update_ficha_medica
from salud.models import EventoAuditoriaFichaMedica, FichaMedicaAdjunto


def _private_response(*, data, message="OK", meta=None, status_code=status.HTTP_200_OK):
    response = success_response(data=data, message=message, meta=meta, status_code=status_code)
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    return response


class BeneficiarioFichaMedicaListCreateView(GenericAPIView):
    permission_classes = [IsAuthenticated, HasMedicalScope]

    def get_throttles(self):
        self.throttle_scope = "medical_record_write" if self.request.method == "POST" else "medical_record_read"
        return [ScopedRateThrottle()]

    def _beneficiario(self, pk):
        beneficiary = get_object_or_404(
            get_medical_scope_beneficiarios_qs(self.request.user), pk=pk
        )
        self.check_object_permissions(self.request, beneficiary)
        return beneficiary

    def get(self, request, beneficiario_id):
        beneficiary = self._beneficiario(beneficiario_id)
        queryset = get_accessible_fichas_medicas_qs(request.user).filter(persona=beneficiary.persona)
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = FichaMedicaListSerializer(page, many=True)
            paginated = self.get_paginated_response(serializer.data).data
            return _private_response(
                data=paginated["results"],
                meta={"count": paginated["count"], "next": paginated["next"], "previous": paginated["previous"]},
            )
        return _private_response(data=FichaMedicaListSerializer(queryset, many=True).data)

    def post(self, request, beneficiario_id):
        self._beneficiario(beneficiario_id)
        serializer = FichaMedicaCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            ficha = create_ficha_medica(user=request.user, beneficiario_id=beneficiario_id, data=serializer.validated_data)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc)) from exc
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return _private_response(
            data=FichaMedicaDetailSerializer(ficha).data,
            message="Ficha médica creada",
            status_code=status.HTTP_201_CREATED,
        )


class FichaMedicaRetrieveView(GenericAPIView):
    permission_classes = [IsAuthenticated, HasMedicalScope]

    def get_throttles(self):
        self.throttle_scope = "medical_record_write" if self.request.method == "PATCH" else "medical_record_read"
        return [ScopedRateThrottle()]

    def get(self, request, pk):
        ficha = get_object_or_404(get_accessible_fichas_medicas_qs(request.user), pk=pk)
        self.check_object_permissions(request, ficha)
        EventoAuditoriaFichaMedica.objects.create(
            ficha=ficha, actor=request.user, tipo=EventoAuditoriaFichaMedica.Tipo.LECTURA
        )
        return _private_response(data=FichaMedicaDetailSerializer(ficha).data)

    def patch(self, request, pk):
        ficha = get_object_or_404(get_accessible_fichas_medicas_qs(request.user), pk=pk)
        self.check_object_permissions(request, ficha)
        serializer = FichaMedicaUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        version = data.pop("version")
        try:
            updated = update_ficha_medica(user=request.user, ficha_id=pk, version=version, data=data)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise ValidationError(details) from exc
        return _private_response(data=FichaMedicaDetailSerializer(updated).data, message="Ficha médica actualizada")


class FichaMedicaAdjuntoListCreateView(GenericAPIView):
    permission_classes = [IsAuthenticated, HasMedicalScope]
    parser_classes = [MultiPartParser, FormParser]

    def get_throttles(self):
        self.throttle_scope = "file_upload" if self.request.method == "POST" else "medical_record_read"
        return [ScopedRateThrottle()]

    def _ficha(self, request, pk):
        ficha = get_object_or_404(get_accessible_fichas_medicas_qs(request.user), pk=pk, archivada_at__isnull=True)
        self.check_object_permissions(request, ficha)
        return ficha

    def get(self, request, pk):
        ficha = self._ficha(request, pk)
        adjuntos = ficha.adjuntos.filter(
            archivada_at__isnull=True,
            estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO,
        )
        page = self.paginate_queryset(adjuntos)
        if page is not None:
            paginated = self.get_paginated_response(FichaMedicaAdjuntoSerializer(page, many=True).data).data
            return _private_response(
                data=paginated["results"],
                meta={"count": paginated["count"], "next": paginated["next"], "previous": paginated["previous"]},
            )
        return _private_response(data=FichaMedicaAdjuntoSerializer(adjuntos, many=True).data)

    def post(self, request, pk):
        self._ficha(request, pk)
        serializer = FichaMedicaAdjuntoUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            adjunto = add_ficha_medica_adjunto(
                user=request.user, ficha_id=pk, tipo=serializer.validated_data["tipo"],
                upload=serializer.validated_data["archivo"],
            )
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"archivo": exc.messages}
            raise ValidationError(details) from exc
        return _private_response(
            data=FichaMedicaAdjuntoSerializer(adjunto).data,
            message="Adjunto médico guardado", status_code=status.HTTP_201_CREATED,
        )


class FichaMedicaAdjuntoDownloadView(GenericAPIView):
    permission_classes = [IsAuthenticated, HasMedicalScope]
    throttle_scope = "private_file_download"
    throttle_classes = [ScopedRateThrottle]

    def get(self, request, pk, adjunto_id):
        ficha = get_object_or_404(get_accessible_fichas_medicas_qs(request.user), pk=pk, archivada_at__isnull=True)
        self.check_object_permissions(request, ficha)
        adjunto = get_object_or_404(
            FichaMedicaAdjunto.objects.filter(
                ficha=ficha,
                archivada_at__isnull=True,
                estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO,
            ), pk=adjunto_id
        )
        try:
            stream = adjunto.archivo.open("rb")
        except (OSError, ValueError) as exc:
            raise Http404 from exc
        try:
            EventoAuditoriaFichaMedica.objects.create(
                ficha=ficha, actor=request.user, tipo=EventoAuditoriaFichaMedica.Tipo.DESCARGA_ADJUNTO
            )
            response = FileResponse(
                stream, as_attachment=True, filename=adjunto.nombre_original,
                content_type=adjunto.mime_type,
            )
        except Exception:
            stream.close()
            raise
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        return response
