from django.shortcuts import get_object_or_404

from api.v1.access import get_medical_scope_beneficiarios_qs
from salud.models import FichaMedica


def get_accessible_fichas_medicas_qs(user):
    return FichaMedica.objects.filter(
        persona__beneficiario__in=get_medical_scope_beneficiarios_qs(user),
    ).select_related(
        "persona",
        "persona__beneficiario__unidad__grupo__zona",
        "persona__beneficiario__unidad__grupo__distrito",
        "persona__beneficiario__unidad__rama",
        "creada_por",
        "actualizada_por",
    )


def get_accessible_ficha_medica_or_404(user, ficha_id):
    return get_object_or_404(get_accessible_fichas_medicas_qs(user), pk=ficha_id)
