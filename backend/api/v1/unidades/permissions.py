from rest_framework.permissions import BasePermission

from api.v1.access import can_manage_group_data


class CanManageAdultAssignment(BasePermission):
    message = "No tiene permisos para gestionar esta asignacion adulta."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_manage_group_data(request.user, obj.unidad.grupo_id)
