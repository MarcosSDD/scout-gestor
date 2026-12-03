import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch, type Path } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import type { RolUnidad } from "../../../../api/unidadesApi";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { useAdultoRolCommand } from "../../../unidades/hooks/useStructuralMutations";
import { useAdultoAsignacionOpcionesQuery } from "../../../unidades/hooks/useStructuralQueries";
import { BackLink } from "../../../../shared/ui/BackLink";
import {
  asignacionAdultoSchema,
  type AsignacionAdultoFormValues,
} from "../schemas/adultosSchemas";
import { useAdultoDetailQuery } from "../hooks/useAdultosQueries";

const rolLabels: Record<RolUnidad, string> = {
  RESPONSABLE: "Responsable",
  ASISTENTE: "Asistente",
  COLABORADOR: "Colaborador",
};
const rolHints: Record<RolUnidad, string> = {
  RESPONSABLE: "Administra la unidad; solo puede existir uno.",
  ASISTENTE: "Administra la unidad.",
  COLABORADOR: "Acceso de solo lectura a la unidad.",
};
// Server errors map directly to these declared fields; the adult is fixed.
const asignacionFieldPaths = [
  "unidad",
  "rol",
] as const satisfies readonly Path<AsignacionAdultoFormValues>[];

const idFromParam = (value?: string) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;

function summaryErrors(
  errors: Record<string, { message?: string }>,
  global: string[],
) {
  return [
    ...Object.entries(errors).map(([name, error]) => ({
      name,
      message: error?.message,
    })),
    ...global.map((message) => ({ message })),
  ];
}

export function AdultoAsignacionPage() {
  const adultoId = idFromParam(useParams().adultoId);
  const returnTo = `/app/personas/adultos/${adultoId}`;
  const detail = useAdultoDetailQuery(adultoId);
  const destinations = useAdultoAsignacionOpcionesQuery(adultoId);
  const mutation = useAdultoRolCommand();
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<AsignacionAdultoFormValues>({
    resolver: zodResolver(asignacionAdultoSchema),
    defaultValues: { unidad: 0, rol: "ASISTENTE" },
  });
  const errors = form.formState.errors;
  // Units without an available cargo are useless and would submit an invalid role.
  const options = (destinations.data?.data ?? []).filter(
    (unit) => unit.roles_permitidos.length > 0,
  );
  const selectedUnitId = useWatch({ control: form.control, name: "unidad" });
  const selectedRole = useWatch({ control: form.control, name: "rol" });
  const selectedUnit = options.find((unit) => unit.id === selectedUnitId);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  // The selector only offers the cargos the server authorizes per unit; the
  // backend still revalidates the POST.
  useEffect(() => {
    if (!selectedUnit) return;
    const allowed = selectedUnit.roles_permitidos;
    if (!allowed.includes(form.getValues("rol"))) {
      form.setValue("rol", allowed[0] ?? "ASISTENTE", {
        shouldValidate: true,
      });
    }
  }, [selectedUnit, form]);

  const adult = detail.data?.data;
  const adultName = adult
    ? `${adult.persona.nombres ?? ""} ${adult.persona.apellidos ?? ""}`.trim()
    : "";

  async function submit(values: AsignacionAdultoFormValues) {
    if (mutation.isPending) return;
    setGlobalErrors([]);
    try {
      await mutation.mutateAsync({
        values: { unidad: values.unidad, adulto: adultoId, rol: values.rol },
      });
      toast.success("Asignación creada.");
      allowDirtyNavigation();
      navigate(returnTo);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyDrfErrors(
        apiError.error.details,
        form.setError,
        asignacionFieldPaths,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (!adultoId)
    return (
      <Page title="Asignar a unidad" returnTo="/app/personas/adultos">
        {unsavedChangesDialog}
        <p role="alert">La ficha no está disponible.</p>
      </Page>
    );
  if (detail.isLoading || destinations.isLoading)
    return (
      <Page title="Asignar a unidad" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="status">Cargando información autorizada…</p>
      </Page>
    );
  if (detail.isError || destinations.isError)
    return (
      <Page title="Asignar a unidad" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">
          No fue posible cargar la ficha o sus unidades autorizadas. Intenta
          nuevamente.
        </p>
      </Page>
    );
  if (!adult)
    return (
      <Page title="Asignar a unidad" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">La ficha no está disponible.</p>
      </Page>
    );
  if (detail.data?.meta?.permissions?.can_manage_adult_assignments !== true)
    return (
      <Page title="Asignar a unidad" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite asignar este adulto.</p>
      </Page>
    );
  if (!options.length)
    return (
      <Page title="Asignar a unidad" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">
          No tienes unidades autorizadas para asignar a este adulto.
        </p>
      </Page>
    );

  const roleOptions = (
    selectedUnit?.roles_permitidos ?? ["RESPONSABLE", "ASISTENTE", "COLABORADOR"]
  ).map((role) => ({
    value: role,
    label: rolLabels[role],
  }));

  return (
    <Page title="Asignar a unidad" returnTo={returnTo}>
      {unsavedChangesDialog}
      <p>
        Agregando una unidad para <strong>{adultName || "este adulto"}</strong>.
        El adulto lo fija esta página; no se crea ni se selecciona otro perfil.
      </p>
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormErrorSummary
          errors={summaryErrors(
            errors as Record<string, { message?: string }>,
            globalErrors,
          )}
        />
        <fieldset>
          <legend>Destino</legend>
          <div className="form-grid">
            <FormSelect
              label="Unidad autorizada"
              options={options.map((unit) => ({
                value: String(unit.id),
                label: `${unit.nombre} · ${unit.grupo_nombre} · ${unit.rama_nombre}`,
              }))}
              {...form.register("unidad", { valueAsNumber: true })}
              error={errors.unidad?.message}
              hint={
                selectedUnit
                  ? undefined
                  : "Solo se muestran unidades de tu alcance donde el adulto aún no está asignado."
              }
            />
            <FormSelect
              label="Cargo en la unidad"
              options={roleOptions}
              {...form.register("rol")}
              error={errors.rol?.message}
              hint={
                selectedRole
                  ? rolHints[selectedRole]
                  : "Selecciona una unidad para ver los cargos disponibles."
              }
            />
          </div>
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Crear asignación"
        />
      </form>
    </Page>
  );
}

function Page({
  title,
  returnTo,
  children,
}: {
  title: string;
  returnTo: string;
  children: ReactNode;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to={returnTo} />
      <article className="home-card">
        <h1 id="form-title">{title}</h1>
        {children}
      </article>
    </section>
  );
}
