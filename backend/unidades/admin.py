from django.contrib import admin

from unidades.models import AdultoUnidadRol, Subgrupo, SubgrupoMiembro, Unidad
from unidades.services import update_unidad, update_unidad_branding


class SubgrupoInline(admin.TabularInline):
    model = Subgrupo
    extra = 0
    autocomplete_fields = ("lider_juvenil",)


class AdultoUnidadRolInline(admin.TabularInline):
    model = AdultoUnidadRol
    extra = 0
    autocomplete_fields = ("adulto",)


@admin.register(Unidad)
class UnidadAdmin(admin.ModelAdmin):
    list_display = ("nombre", "grupo", "rama", "estado", "cupo_maximo")
    list_filter = ("estado", "rama")
    search_fields = ("nombre", "grupo__nombre_oficial")
    autocomplete_fields = ("grupo", "rama")
    inlines = [SubgrupoInline, AdultoUnidadRolInline]

    def save_model(self, request, obj, form, change):
        """Keep admin edits on the same guarded command as the API.

        ``save_related`` runs after this hook, so an existing assignment is
        still present when a state transition is checked.  New units retain
        Django admin's normal creation flow; existing units use the service
        so a staff user cannot bypass the deactivation invariant.
        """
        if not change:
            return super().save_model(request, obj, form, change)

        structural_fields = {
            field: getattr(obj, field)
            for field in form.changed_data
            if field in {"grupo", "rama", "nombre", "tipo_composicion", "estado", "cupo_maximo"}
        }
        if structural_fields:
            update_unidad(user=request.user, unidad=obj, data=structural_fields)

        branding_fields = {
            field: getattr(obj, field)
            for field in form.changed_data
            if field in {"logo", "portada"}
        }
        if branding_fields:
            update_unidad_branding(user=request.user, unidad=obj, data=branding_fields)


@admin.register(Subgrupo)
class SubgrupoAdmin(admin.ModelAdmin):
    list_display = ("nombre", "unidad", "lider_juvenil")
    search_fields = ("nombre", "unidad__nombre")
    autocomplete_fields = ("unidad", "lider_juvenil")


@admin.register(SubgrupoMiembro)
class SubgrupoMiembroAdmin(admin.ModelAdmin):
    list_display = ("subgrupo", "beneficiario")
    autocomplete_fields = ("subgrupo", "beneficiario")


@admin.register(AdultoUnidadRol)
class AdultoUnidadRolAdmin(admin.ModelAdmin):
    list_display = ("unidad", "adulto", "rol")
    list_filter = ("rol",)
    autocomplete_fields = ("unidad", "adulto")

# Register your models here.
