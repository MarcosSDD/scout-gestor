from django.urls import path

from api.v1.salud.views import BeneficiarioFichaMedicaListCreateView, FichaMedicaRetrieveView


urlpatterns = [
    path(
        "beneficiarios/<int:beneficiario_id>/fichas-medicas/",
        BeneficiarioFichaMedicaListCreateView.as_view(),
        name="salud-beneficiario-fichas-medicas",
    ),
    path("fichas-medicas/<int:pk>/", FichaMedicaRetrieveView.as_view(), name="salud-ficha-medica-detail"),
]
