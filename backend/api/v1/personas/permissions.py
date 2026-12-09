from rest_framework.permissions import BasePermission

from api.v1.access import (
    can_deactivate_adulto,
    can_reactivate_adulto,
    can_deactivate_beneficiario,
    can_manage_adulto_team,
    can_reactivate_beneficiario,
)


class CanEditAdultoProfile(BasePermission):
    """Representative/staff authority for the adult profile resource."""

    message = "No tiene permisos para editar adultos."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_manage_adulto_team(request.user, obj)


class CanDeactivateAdulto(BasePermission):
    message = "No tiene permisos para dar de baja este adulto."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_deactivate_adulto(request.user, obj)


class CanReactivateAdulto(BasePermission):
    message = "No tiene permisos para reactivar este adulto."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_reactivate_adulto(request.user, obj)


class CanDeactivateBeneficiario(BasePermission):
    """Defense-in-depth permission for the dedicated deactivation command."""

    message = "No tiene permisos para dar de baja este beneficiario."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        # Let the service return the idempotent repeated-command validation for
        # an already inactive, scoped record; this never authorizes a mutation.
        return not obj.activo or can_deactivate_beneficiario(request.user, obj)


class CanReactivateBeneficiario(BasePermission):
    message = "No tiene permisos para reactivar este beneficiario."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_reactivate_beneficiario(request.user, obj)
