from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.utils import timezone
import datetime
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.throttling import ScopedRateThrottle

from api.v1.access import (
    ALTA_ADULTO_ROLES_COMPLETOS,
    can_create_subgrupo, can_edit_subgrupo, can_edit_unidad, can_manage_unidad_branding, can_manage_group_data,
    can_manage_unidad_memberships, get_accessible_adultos_qs,
    get_accessible_beneficiarios_qs,
    get_accessible_subgrupo_miembros_qs,
    get_accessible_subgrupos_qs, get_accessible_unidades_qs, get_alta_beneficiario_unidades_qs,
    get_alta_adulto_unidades_qs, get_alta_adulto_roles_permitidos, allowed_alta_adulto_roles,
    get_structural_adulto_unidad_roles_qs, get_structural_subgrupo_miembros_qs,
    get_structural_subgrupos_qs, get_structural_unidades_qs,
    get_unidad_roles,
    get_editable_unidad_ids,
    get_manageable_grupos_qs, get_responsable_grupo_ids, is_full_access, can_relevar_responsable_unidad,
    can_reactivate_unidad,
    can_manage_ciclo, get_accessible_ciclos_qs,
)
from api.v1.responses import success_response
from api.v1.unidades.permissions import CanManageAdultAssignment
from api.v1.unidades.serializers import (
    AdultoUnidadRolListSerializer, AdultoUnidadRolWriteSerializer, OpcionGrupoSerializer, OpcionUnidadQuerySerializer,
    OpcionAltaBeneficiarioUnidadSerializer, OpcionAltaAdultoUnidadSerializer, OpcionUnidadSerializer,
    OpcionDestinoMembresiaSerializer, OpcionPersonaSerializer, SubgrupoListSerializer, SubgrupoMiembroListSerializer,
    SubgrupoMiembroReasignacionSerializer, SubgrupoMiembroWriteSerializer,
    SubgrupoWriteSerializer, UnidadBrandingSerializer, UnidadComposedWriteSerializer, UnidadDetailSerializer,
    UnidadListSerializer, UnidadWriteSerializer, UnidadBajaSerializer,
    ResponsableRelevoSerializer, UnidadReactivacionSerializer,
    CicloTrabajoSerializer, CicloTrabajoWriteSerializer,
)
from personas.models import Beneficiario, EstadoPersona
from unidades.models import AdultoUnidadRol, EstadoUnidad, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad
from unidades.services import (
    create_adulto_unidad_rol, create_subgrupo, create_subgrupo_miembro, create_unidad,
    reassign_subgrupo_miembro, update_adulto_unidad_rol, update_subgrupo, update_unidad_branding,
    update_unidad_composed, deactivate_unidad, reactivate_unidad,
    ResponsableRelevoConflict, relevar_responsable_unidad,
    create_ciclo_trabajo, update_ciclo_trabajo, close_ciclo_trabajo,
)
from unidades.selectors import unidad_detail_summary


class _ListResponseMixin:
    def _list_response(self, queryset, serializer_class, permissions_for_page=None):
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = serializer_class(page, many=True)
            response = self.get_paginated_response(serializer.data)
            meta = {key: response.data[key] for key in ("count", "next", "previous")}
            if permissions_for_page is not None:
                meta["permissions"] = permissions_for_page(page)
            return success_response(data=serializer.data, meta=meta)
        data = serializer_class(queryset, many=True).data
        meta = {"permissions": permissions_for_page(queryset)} if permissions_for_page is not None else None
        return success_response(data=data, meta=meta)


def _reject_fields(request, fields, message="Esta relacion no puede modificarse por este endpoint"):
    invalid = set(request.data) - set(fields)
    if invalid:
        raise ValidationError({field: message for field in invalid})


def _service(command, **kwargs):
    try:
        return command(**kwargs)
    except DjangoValidationError as exc:
        raise ValidationError(exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}) from exc


def _private_image_response(field_file):
    response = FileResponse(field_file.open("rb"), as_attachment=False, filename=field_file.name.rsplit("/", 1)[-1])
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


def _meta(user, unidad, kind):
    group_manager = can_manage_group_data(user, unidad.grupo_id)
    membership_manager = can_manage_unidad_memberships(user, unidad)
    if kind == "unidad":
        permissions = {
            # Must match the authority used by PATCH and the list contract.
            "can_edit": can_edit_unidad(user, unidad),
            "can_create_subgroup": can_create_subgrupo(user, unidad),
            "can_manage_memberships": membership_manager,
            "can_manage_adult_assignments": group_manager,
            "can_manage_branding": can_manage_unidad_branding(user, unidad),
            "can_manage_ciclos": can_manage_ciclo(user, unidad),
            # UX capability only: the explicit reactivation command re-checks
            # current group authority under the unit lock.
            "can_reactivate": can_reactivate_unidad(user, unidad),
        }
    elif kind == "subgrupo":
        permissions = {
            "can_edit": membership_manager,
            "can_manage_memberships": membership_manager,
            "can_assign_leader": membership_manager,
        }
    elif kind == "miembro":
        permissions = {"can_reassign": membership_manager}
    else:
        permissions = {"can_edit_role": group_manager}
    meta = {"permissions": permissions}
    if kind == "unidad":
        meta["summary"] = unidad_detail_summary(unidad.id)
    return meta


class UnidadListCreateView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_structural_unidades_qs(self.request.user).select_related("grupo", "rama").order_by("nombre")

    def get(self, request):
        queryset = self.get_queryset()
        for field, param in (("grupo_id", "grupo_id"), ("rama_id", "rama_id"), ("estado", "estado")):
            if request.query_params.get(param):
                queryset = queryset.filter(**{field: request.query_params[param]})
        if request.query_params.get("search"):
            queryset = queryset.filter(nombre__icontains=request.query_params["search"].strip())
        return self._list_response(queryset, UnidadListSerializer, permissions_for_page=self._permissions_for_page)

    def _permissions_for_page(self, page):
        responsible_group_ids = None
        if not is_full_access(self.request.user):
            # Resolve the responsible groups once for the current page.  The
            # per-unit authority remains can_edit_unidad; the optional cache
            # only prevents repeating the same relationship query.
            responsible_group_ids = set(get_responsable_grupo_ids(self.request.user))
        return {
            str(unidad.id): {
                "can_edit": can_edit_unidad(
                    self.request.user,
                    unidad,
                    responsible_group_ids=responsible_group_ids,
                )
            }
            for unidad in page
        }

    def post(self, request):
        grupo_id = request.data.get("grupo")
        if not grupo_id or not can_manage_group_data(request.user, int(grupo_id)):
            raise PermissionDenied("No tiene permisos para crear unidades en este grupo")
        serializer = UnidadWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = _service(create_unidad, user=request.user, data=serializer.validated_data)
        return success_response(data=UnidadDetailSerializer(instance).data, message="Unidad creada", status_code=status.HTTP_201_CREATED)


class CicloTrabajoListCreateView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_accessible_ciclos_qs(self.request.user).select_related("unidad", "creado_por", "cerrado_por")

    def get(self, request):
        queryset = self.get_queryset()
        if request.query_params.get("unidad_id"):
            queryset = queryset.filter(unidad_id=request.query_params["unidad_id"])
        if request.query_params.get("activo") in ("true", "false"):
            queryset = queryset.filter(activo=request.query_params["activo"] == "true")
        return self._list_response(queryset, CicloTrabajoSerializer)

    def post(self, request):
        serializer = CicloTrabajoWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = _service(create_ciclo_trabajo, user=request.user, data=serializer.validated_data)
        return success_response(data=CicloTrabajoSerializer(instance).data, message="Ciclo de trabajo creado", status_code=status.HTTP_201_CREATED)


class CicloTrabajoRetrieveUpdateView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_accessible_ciclos_qs(self.request.user).select_related("unidad", "creado_por", "cerrado_por")

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        return success_response(data=CicloTrabajoSerializer(instance).data, meta={"permissions": {"can_edit": can_manage_ciclo(request.user, instance)}})

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if "unidad" in request.data:
            raise ValidationError({"unidad": "La unidad del ciclo no puede modificarse."})
        serializer = CicloTrabajoWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = _service(update_ciclo_trabajo, user=request.user, ciclo=instance, data=serializer.validated_data)
        return success_response(data=CicloTrabajoSerializer(instance).data, message="Ciclo de trabajo actualizado")


class CicloTrabajoCierreView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        ciclo = get_object_or_404(get_accessible_ciclos_qs(request.user).select_related("unidad"), pk=pk)
        instance = _service(close_ciclo_trabajo, user=request.user, ciclo_id=ciclo.pk,
                            observaciones_salida=request.data.get("observaciones_salida", ""))
        return success_response(data=CicloTrabajoSerializer(instance).data, message="Ciclo de trabajo cerrado")


class UnidadRetrieveUpdateView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        return get_accessible_unidades_qs(self.request.user).select_related("grupo", "rama")

    def get(self, request, pk):
        instance = get_object_or_404(
            get_structural_unidades_qs(request.user).select_related("grupo", "rama"), pk=pk
        )
        return success_response(data=UnidadDetailSerializer(instance).data, meta=_meta(request.user, instance, "unidad"))

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        serializer = UnidadComposedWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        structural = {
            key: value for key, value in serializer.validated_data.items()
            if key in {"nombre", "tipo_composicion", "cupo_maximo"}
        }
        branding = {
            key: value for key, value in serializer.validated_data.items()
            if key in {"logo", "portada"} or (key in {"restaurar_logo", "restaurar_portada"} and value)
        }
        instance = _service(
            update_unidad_composed,
            user=request.user,
            unidad=instance,
            data=structural,
            branding_data=branding,
        )
        return success_response(data=UnidadDetailSerializer(instance).data, message="Unidad actualizada")


class UnidadBajaView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        unidad = get_object_or_404(
            get_accessible_unidades_qs(request.user).select_related("grupo", "rama"), pk=pk
        )
        serializer = UnidadBajaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = _service(
            deactivate_unidad,
            user=request.user,
            unidad_id=unidad.pk,
            motivo_baja=serializer.validated_data["motivo_baja"],
        )
        return success_response(data=UnidadDetailSerializer(instance).data, message="Unidad dada de baja")


class UnidadReactivacionView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        # Do not use the former unit assignment as a queryset permission: the
        # service checks current group authority under the unit lock.
        unidad = get_object_or_404(Unidad.objects.select_related("grupo", "rama"), pk=pk)
        serializer = UnidadReactivacionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = _service(
            reactivate_unidad,
            user=request.user,
            unidad_id=unidad.pk,
            motivo=serializer.validated_data["motivo"],
        )
        return success_response(
            data=UnidadDetailSerializer(instance).data,
            meta=_meta(request.user, instance, "unidad"),
            message="Unidad reactivada",
        )


class UnidadBrandingView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "unit_image_upload"

    def patch(self, request, pk):
        instance = get_object_or_404(
            get_accessible_unidades_qs(request.user).select_related("grupo", "rama"), pk=pk
        )
        if not can_manage_unidad_branding(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar las imágenes de esta unidad")
        _reject_fields(request, {"logo", "portada", "restaurar_logo", "restaurar_portada"})
        serializer = UnidadBrandingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = _service(update_unidad_branding, user=request.user, unidad=instance, data=serializer.validated_data)
        return success_response(data=UnidadDetailSerializer(instance).data, message="Imágenes de unidad actualizadas")


class UnidadBrandingDownloadView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "private_file_download"

    def get(self, request, pk, field):
        if field not in {"logo", "portada"}:
            raise ValidationError({"field": "Imagen no disponible"})
        unidad = get_object_or_404(get_structural_unidades_qs(request.user), pk=pk)
        file = getattr(unidad, field)
        if not file:
            raise ValidationError({field: "La unidad no tiene esta imagen disponible"})
        return _private_image_response(file)


class AdultoUnidadRolListCreateView(_ListResponseMixin, GenericAPIView):
    def get_queryset(self):
        return get_structural_adulto_unidad_roles_qs(self.request.user).select_related("unidad", "adulto__persona").order_by("unidad__nombre", "rol")

    def get(self, request):
        queryset = self.get_queryset()
        if request.query_params.get("unidad_id"):
            queryset = queryset.filter(unidad_id=request.query_params["unidad_id"])
        if request.query_params.get("adulto_id"):
            try:
                adulto_id = int(request.query_params["adulto_id"])
            except (TypeError, ValueError):
                raise ValidationError({"adulto_id": "Debe ser un entero."})
            queryset = queryset.filter(adulto_id=adulto_id)
        return self._list_response(queryset, AdultoUnidadRolListSerializer)

    def post(self, request):
        serializer = AdultoUnidadRolWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        unidad = serializer.validated_data["unidad"]
        adulto = serializer.validated_data["adulto"]
        if not can_manage_group_data(request.user, unidad.grupo_id):
            raise PermissionDenied("No tiene permisos para asignar adultos en esta unidad")
        if not is_full_access(request.user) and not AdultoUnidadRol.objects.filter(adulto=adulto, unidad__grupo_id=unidad.grupo_id).exists():
            raise PermissionDenied("El adulto debe estar vinculado de forma segura al grupo.")
        instance = _service(create_adulto_unidad_rol, user=request.user, data=serializer.validated_data)
        return success_response(data=AdultoUnidadRolListSerializer(instance).data, message="Asignacion creada", status_code=status.HTTP_201_CREATED)


class AdultoUnidadRolRetrieveUpdateView(GenericAPIView):
    permission_classes = [IsAuthenticated, CanManageAdultAssignment]
    def get_queryset(self):
        return AdultoUnidadRol.objects.select_related("unidad", "adulto__persona").filter(unidad__in=get_accessible_unidades_qs(self.request.user))

    def get(self, request, pk):
        instance = get_object_or_404(
            get_structural_adulto_unidad_roles_qs(request.user).select_related("unidad", "adulto__persona"),
            pk=pk,
        )
        meta = _meta(request.user, instance.unidad, "adulto")
        meta["permissions"]["can_edit_role"] = bool(
            meta["permissions"]["can_edit_role"]
            or can_relevar_responsable_unidad(request.user, instance.unidad)
        )
        return success_response(data=AdultoUnidadRolListSerializer(instance).data, meta=meta)

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_manage_group_data(request.user, instance.unidad.grupo_id):
            raise PermissionDenied("No tiene permisos para editar esta asignacion")
        self.check_object_permissions(request, instance)
        _reject_fields(request, {"rol"})
        serializer = AdultoUnidadRolWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = _service(update_adulto_unidad_rol, user=request.user, asignacion=instance, data=serializer.validated_data)
        return success_response(data=AdultoUnidadRolListSerializer(instance).data, message="Asignacion actualizada")


class ResponsableRelevoView(GenericAPIView):
    """Shared handoff command used by structural and adult-profile clients."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        unidad = get_object_or_404(Unidad.objects.select_related("grupo"), pk=pk)
        serializer = ResponsableRelevoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        from personas.models import Adulto

        nuevo = Adulto.objects.filter(pk=data["nuevo_responsable_adulto_id"]).first()
        if nuevo is None:
            error = APIException("El contexto de responsables cambio; vuelva a cargar la unidad.", code="conflict")
            error.status_code = status.HTTP_409_CONFLICT
            raise error
        try:
            incoming, outgoing = relevar_responsable_unidad(
                user=request.user,
                unidad=unidad,
                nuevo_adulto=nuevo,
                responsable_actual_id=data.get("responsable_actual_adulto_id"),
                confirmar=data["confirmar"],
            )
        except ResponsableRelevoConflict as exc:
            error = APIException(str(exc), code="conflict")
            error.status_code = status.HTTP_409_CONFLICT
            raise error from exc
        except DjangoValidationError as exc:
            raise ValidationError(exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}) from exc
        return success_response(
            data={
                "unidad": unidad.pk,
                "responsable": AdultoUnidadRolListSerializer(incoming).data,
                "saliente": AdultoUnidadRolListSerializer(outgoing).data,
            },
            message="Responsable de unidad relevado",
        )


class SubgrupoListCreateView(_ListResponseMixin, GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_structural_subgrupos_qs(self.request.user).select_related("unidad", "lider_juvenil__persona").order_by("unidad__nombre", "nombre")

    def get(self, request):
        queryset = self.get_queryset()
        if request.query_params.get("unidad_id"):
            queryset = queryset.filter(unidad_id=request.query_params["unidad_id"])
        return self._list_response(queryset, SubgrupoListSerializer)

    def post(self, request):
        serializer = SubgrupoWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not can_create_subgrupo(request.user, serializer.validated_data["unidad"]):
            raise PermissionDenied("No tiene permisos para crear subgrupos en esta unidad")
        instance = _service(create_subgrupo, user=request.user, data=serializer.validated_data)
        return success_response(data=SubgrupoListSerializer(instance).data, message="Subgrupo creado", status_code=status.HTTP_201_CREATED)


class SubgrupoRetrieveUpdateView(GenericAPIView):
    def get_queryset(self):
        return get_accessible_subgrupos_qs(self.request.user).select_related("unidad", "lider_juvenil__persona")

    def get(self, request, pk):
        instance = get_object_or_404(
            get_structural_subgrupos_qs(request.user).select_related("unidad", "lider_juvenil__persona"),
            pk=pk,
        )
        return success_response(data=SubgrupoListSerializer(instance).data, meta=_meta(request.user, instance.unidad, "subgrupo"))

    def patch(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        if not can_edit_subgrupo(request.user, instance):
            raise PermissionDenied("No tiene permisos para editar este subgrupo")
        _reject_fields(request, {"nombre", "lider_juvenil"})
        serializer = SubgrupoWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        instance = _service(update_subgrupo, user=request.user, subgrupo=instance, data=serializer.validated_data)
        return success_response(data=SubgrupoListSerializer(instance).data, message="Subgrupo actualizado")


class SubgrupoMiembroListCreateView(_ListResponseMixin, GenericAPIView):
    def get_queryset(self):
        return get_structural_subgrupo_miembros_qs(self.request.user).select_related("subgrupo__unidad", "beneficiario__persona").order_by("subgrupo__nombre", "beneficiario__persona__apellidos")

    def get(self, request):
        queryset = self.get_queryset()
        for field in ("subgrupo_id", "beneficiario_id"):
            if request.query_params.get(field):
                queryset = queryset.filter(**{field: request.query_params[field]})
        return self._list_response(queryset, SubgrupoMiembroListSerializer)

    def post(self, request):
        serializer = SubgrupoMiembroWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not can_manage_unidad_memberships(request.user, serializer.validated_data["subgrupo"].unidad):
            raise PermissionDenied("No tiene permisos para editar miembros de este subgrupo")
        instance = _service(create_subgrupo_miembro, user=request.user, data=serializer.validated_data)
        return success_response(data=SubgrupoMiembroListSerializer(instance).data, message="Miembro asignado", status_code=status.HTTP_201_CREATED)


class SubgrupoMiembroRetrieveUpdateView(GenericAPIView):
    def get_queryset(self):
        return get_structural_subgrupo_miembros_qs(self.request.user).select_related("subgrupo__unidad", "beneficiario__persona")

    def get(self, request, pk):
        instance = get_object_or_404(self.get_queryset(), pk=pk)
        return success_response(data=SubgrupoMiembroListSerializer(instance).data, meta=_meta(request.user, instance.subgrupo.unidad, "miembro"))


class SubgrupoMiembroReasignacionView(GenericAPIView):
    def patch(self, request, pk):
        miembro = get_object_or_404(get_accessible_subgrupo_miembros_qs(request.user).select_related("subgrupo__unidad"), pk=pk)
        _reject_fields(request, {"subgrupo"}, "Este endpoint solo acepta subgrupo.")
        serializer = SubgrupoMiembroReasignacionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        destino = serializer.validated_data["subgrupo"]
        if not can_manage_unidad_memberships(request.user, miembro.subgrupo.unidad) or not can_manage_unidad_memberships(request.user, destino.unidad):
            raise PermissionDenied("No tiene permisos sobre la unidad de origen o destino.")
        instance = _service(reassign_subgrupo_miembro, user=request.user, miembro=miembro, subgrupo=destino)
        return success_response(data=SubgrupoMiembroListSerializer(instance).data, message="Miembro reasignado")


class OpcionesGruposView(_ListResponseMixin, GenericAPIView):
    def get(self, request):
        queryset = get_manageable_grupos_qs(request.user).order_by("nombre_oficial")
        if request.query_params.get("search"):
            queryset = queryset.filter(nombre_oficial__icontains=request.query_params["search"].strip())
        return self._list_response(queryset, OpcionGrupoSerializer)


class OpcionesUnidadesView(GenericAPIView):
    def get(self, request):
        query_serializer = OpcionUnidadQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)

        accessible_beneficiarios = get_accessible_beneficiarios_qs(request.user)
        queryset = (
            Unidad.objects.select_related("grupo", "rama")
            .filter(
                Q(pk__in=get_accessible_unidades_qs(request.user))
                | Q(pk__in=accessible_beneficiarios.values("unidad_id")),
                rama_id=query_serializer.validated_data["rama_id"],
            )
            .distinct()
            .order_by("grupo__nombre_oficial", "nombre")
        )
        return success_response(data=OpcionUnidadSerializer(queryset, many=True).data)


class OpcionesAltaBeneficiarioUnidadesView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = get_alta_beneficiario_unidades_qs(request.user).select_related("grupo", "rama").order_by(
            "grupo__nombre_oficial", "nombre"
        )
        return success_response(data=OpcionAltaBeneficiarioUnidadSerializer(queryset, many=True).data)


class OpcionesAltaAdultoUnidadesView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = list(get_alta_adulto_unidades_qs(request.user).select_related("grupo", "rama").order_by("grupo__nombre_oficial", "nombre"))
        ids = [unidad.pk for unidad in queryset]
        responsible_group_ids = set(get_responsable_grupo_ids(request.user))
        unit_roles = {
            row.unidad_id: row.rol for row in get_unidad_roles(request.user).filter(
                unidad_id__in=ids, rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)
            )
        }
        occupied = set(AdultoUnidadRol.objects.filter(
            unidad_id__in=ids, rol=RolAdultoUnidad.RESPONSABLE
        ).values_list("unidad_id", flat=True))
        items = []
        for unidad in queryset:
            roles = allowed_alta_adulto_roles(
                full_access=is_full_access(request.user),
                responsible_group=unidad.grupo_id in responsible_group_ids,
                unit_role=unit_roles.get(unidad.pk),
            )
            if unidad.pk in occupied:
                roles = tuple(role for role in roles if role != RolAdultoUnidad.RESPONSABLE)
            unidad.roles_permitidos = roles
            items.append(unidad)
        return success_response(data=OpcionAltaAdultoUnidadSerializer(items, many=True).data)


class OpcionesBeneficiariosView(_ListResponseMixin, GenericAPIView):
    def get(self, request):
        subgrupo_id = request.query_params.get("subgrupo_id")
        if subgrupo_id:
            subgrupo = get_object_or_404(get_accessible_subgrupos_qs(request.user).select_related("unidad"), pk=subgrupo_id)
            if not can_edit_subgrupo(request.user, subgrupo):
                raise PermissionDenied("No tiene permisos para asignar lideres en este subgrupo")
            queryset = Beneficiario.objects.select_related("persona").filter(
                membresias_subgrupo__subgrupo=subgrupo, activo=True, persona__estado=EstadoPersona.ACTIVO
            ).distinct()
        else:
            unidad = get_object_or_404(get_accessible_unidades_qs(request.user), pk=request.query_params.get("unidad_id"))
            if not can_manage_unidad_memberships(request.user, unidad):
                raise PermissionDenied("No tiene permisos para esta unidad")
            queryset = Beneficiario.objects.select_related("persona").filter(
                unidad=unidad, activo=True, persona__estado=EstadoPersona.ACTIVO
            ).exclude(membresias_subgrupo__subgrupo__unidad=unidad).distinct()
        if request.query_params.get("search"):
            search = request.query_params["search"].strip()
            queryset = queryset.filter(Q(persona__nombres__icontains=search) | Q(persona__apellidos__icontains=search))
        queryset = queryset.order_by("persona__apellidos", "persona__nombres")
        return self._list_response(queryset, OpcionPersonaSerializer)


class OpcionesAdultosView(_ListResponseMixin, GenericAPIView):
    def get(self, request):
        unidad = get_object_or_404(get_accessible_unidades_qs(request.user), pk=request.query_params.get("unidad_id"))
        if not can_manage_group_data(request.user, unidad.grupo_id):
            raise PermissionDenied("No tiene permisos para esta unidad")
        queryset = get_accessible_adultos_qs(request.user).select_related("persona").filter(persona__estado=EstadoPersona.ACTIVO)
        if not is_full_access(request.user):
            queryset = queryset.filter(asignaciones_unidad__unidad__grupo_id=unidad.grupo_id)
        queryset = queryset.exclude(asignaciones_unidad__isnull=False).distinct().order_by("persona__apellidos", "persona__nombres")
        if request.query_params.get("search"):
            search = request.query_params["search"].strip()
            queryset = queryset.filter(Q(persona__nombres__icontains=search) | Q(persona__apellidos__icontains=search))
        return self._list_response(queryset, OpcionPersonaSerializer)


class OpcionesAsignacionAdultoView(GenericAPIView):
    """Unit destinations where the actor may assign an already-known adult.

    The adult is fixed by query because this flow starts from the adult detail
    page. It never creates a Persona/Adulto and never offers an unscoped adult
    selector.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        raw_adulto_id = request.query_params.get("adulto_id")
        if not raw_adulto_id:
            raise ValidationError({"adulto_id": "Requerido."})
        try:
            adulto_id = int(raw_adulto_id)
        except (TypeError, ValueError):
            raise ValidationError({"adulto_id": "Debe ser un entero."})
        adulto = get_object_or_404(get_accessible_adultos_qs(request.user), pk=adulto_id)

        if is_full_access(request.user):
            queryset = Unidad.objects.select_related("grupo", "rama").filter(
                estado=EstadoUnidad.ACTIVA
            )
        else:
            group_ids = get_responsable_grupo_ids(request.user)
            if not group_ids:
                raise PermissionDenied("No tiene permisos para asignar adultos")
            queryset = Unidad.objects.select_related("grupo", "rama").filter(
                estado=EstadoUnidad.ACTIVA, grupo_id__in=group_ids
            )
        queryset = queryset.exclude(
            id__in=adulto.asignaciones_unidad.values("unidad_id")
        ).order_by("grupo__nombre_oficial", "nombre")

        unit_ids = [unidad.pk for unidad in queryset]
        occupied = set(
            AdultoUnidadRol.objects.filter(
                unidad_id__in=unit_ids, rol=RolAdultoUnidad.RESPONSABLE
            ).values_list("unidad_id", flat=True)
        )
        for unidad in queryset:
            roles = list(ALTA_ADULTO_ROLES_COMPLETOS)
            if unidad.pk in occupied:
                roles = [role for role in roles if role != RolAdultoUnidad.RESPONSABLE]
            unidad.roles_permitidos = roles
        return success_response(
            data=OpcionAltaAdultoUnidadSerializer(queryset, many=True).data
        )


class OpcionesDestinosMembresiaView(_ListResponseMixin, GenericAPIView):
    def get(self, request):
        miembro = get_object_or_404(get_accessible_subgrupo_miembros_qs(request.user).select_related("subgrupo__unidad"), pk=request.query_params.get("miembro_id"))
        if not can_manage_unidad_memberships(request.user, miembro.subgrupo.unidad):
            raise PermissionDenied("No tiene permisos para esta membresia")
        if is_full_access(request.user):
            allowed = Q()
        else:
            allowed = Q(unidad__grupo_id__in=get_manageable_grupos_qs(request.user).values("id")) | Q(
                unidad_id__in=get_editable_unidad_ids(request.user)
            )
        queryset = Subgrupo.objects.select_related("unidad").filter(allowed, unidad__estado="ACTIVA")
        if request.query_params.get("search"):
            search = request.query_params["search"].strip()
            queryset = queryset.filter(Q(nombre__icontains=search) | Q(unidad__nombre__icontains=search))
        queryset = queryset.order_by("unidad__nombre", "nombre")
        return self._list_response(queryset, OpcionDestinoMembresiaSerializer)
