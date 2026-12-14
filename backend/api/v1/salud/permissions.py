from rest_framework.permissions import BasePermission

from api.v1.access import can_access_medical_beneficiario


class HasMedicalScope(BasePermission):
    message = "No tiene permisos para acceder a fichas médicas."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        beneficiary = getattr(getattr(obj, "persona", None), "beneficiario", obj)
        return can_access_medical_beneficiario(request.user, beneficiary)
