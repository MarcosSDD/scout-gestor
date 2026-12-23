import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { CheckboxPillboxGroup } from "../../../../shared/forms/CheckboxPillboxGroup";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormDatePickerField } from "../../../../shared/forms/FormDatePicker";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { FormTextarea } from "../../../../shared/forms/FormTextarea";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { BackLink } from "../../../../shared/ui/BackLink";
import { ConfirmationDialog } from "../../../../shared/ui/ConfirmationDialog";
import { useBeneficiarioDetailQuery } from "../../beneficiarios/hooks/useBeneficiariosQueries";
import { useCiclosQuery } from "../../../unidades/hooks/useStructuralQueries";
import { CicloAsociado } from "../components/CicloAsociado";
import { useProgresionMutation } from "../hooks/useProgresionesMutations";
import {
  useAreasDesarrolloQuery,
  useProgresionQuery,
} from "../hooks/useProgresionesQueries";
import {
  progressionId,
  progressionTypeLabels,
} from "../progresionPresentation";
import {
  progresionSchema,
  type ProgresionFormValues,
} from "../schemas/progresionesSchemas";

const summaryErrors = (
  errors: Record<string, { message?: string }>,
  global: string[],
) => [
  ...Object.entries(errors).map(([name, error]) => ({
    name,
    message: error.message,
  })),
  ...global.map((message) => ({ message })),
];

export function ProgresionFormPage() {
  const { beneficiarioId, progresionId } = useParams();
  const beneficiario = progressionId(beneficiarioId);
  const progresionIdNumber = progressionId(progresionId);
  const detail = useProgresionQuery(progresionIdNumber);
  const beneficiarioDetail = useBeneficiarioDetailQuery(beneficiario);
  const ciclosActivos = useCiclosQuery({
    unidad_id: beneficiarioDetail.data?.data?.unidad ?? 0,
    activo: true,
  });
  const areas = useAreasDesarrolloQuery();
  const mutation = useProgresionMutation(
    beneficiario,
    progresionIdNumber || undefined,
  );
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const [withoutCycleValues, setWithoutCycleValues] = useState<ProgresionFormValues | null>(null);
  const form = useForm<ProgresionFormValues>({
    resolver: zodResolver(progresionSchema),
    defaultValues: {
      beneficiario,
      fecha: "",
      tipo: "DURANTE_CICLO",
      texto: "",
      areas: [],
      confirmar_sin_ciclo: false,
    },
  });
  useEffect(() => {
    if (progresionIdNumber && detail.data?.data) {
      const registro = detail.data.data;
      form.reset({
        beneficiario,
        fecha: registro.fecha,
        tipo: registro.tipo,
        texto: registro.texto,
        areas: registro.areas.map((area) => area.id),
        confirmar_sin_ciclo: false,
      });
    }
  }, [beneficiario, detail.data, form, progresionIdNumber]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  const selectedAreas = useWatch({ control: form.control, name: "areas" });
  const errors = form.formState.errors;
  const cicloActivo = ciclosActivos.data?.data[0];
  const withoutActiveCycle = Boolean(
    !progresionIdNumber
      && beneficiarioDetail.data?.data
      && !beneficiarioDetail.isError
      && !ciclosActivos.isLoading
      && !ciclosActivos.isError
      && !cicloActivo,
  );
  function toggleArea(areaId: number) {
    form.setValue(
      "areas",
      selectedAreas.includes(areaId)
        ? selectedAreas.filter((value) => value !== areaId)
        : [...selectedAreas, areaId],
      { shouldDirty: true, shouldValidate: true },
    );
  }
  return (
    <section className="home-feed form-page" aria-labelledby="progress-form-title">
      {unsavedChangesDialog}
      <article className="home-card">
        <h1 id="progress-form-title">
          {progresionIdNumber ? "Editar progreso" : "Registrar progreso"}
        </h1>
        {!progresionIdNumber && cicloActivo ? (
          <CicloAsociado ciclo={cicloActivo} variant="notice" />
        ) : null}
        {withoutActiveCycle ? <CicloAsociado variant="no-cycle" /> : null}
        {!progresionIdNumber && beneficiarioDetail.isError ? (
          <p role="alert">
            No fue posible comprobar el ciclo activo. <button type="button" onClick={() => void beneficiarioDetail.refetch()}>Reintentar</button>
          </p>
        ) : null}
        {!progresionIdNumber && !beneficiarioDetail.isError && ciclosActivos.isError ? (
          <p role="alert">
            No fue posible comprobar el ciclo activo. <button type="button" onClick={() => void ciclosActivos.refetch()}>Reintentar</button>
          </p>
        ) : null}
        <form
          className="domain-form"
          noValidate
          onSubmit={form.handleSubmit(async (values) => {
            try {
              await mutation.mutateAsync(values);
              toast.success("Registro guardado.");
              allowDirtyNavigation();
              navigate(`/app/personas/beneficiarios/${beneficiario}/progresiones`);
            } catch (error) {
              const apiError = toApiError(error);
              if (!progresionIdNumber && (apiError.error.details as Record<string, unknown> | undefined)?.confirmar_sin_ciclo) {
                setWithoutCycleValues(values);
                return;
              }
              setGlobalErrors(
                applyDrfErrors(apiError.error.details, form.setError, [
                  "beneficiario",
                  "fecha",
                  "tipo",
                  "texto",
                  "areas",
                ]),
              );
            }
          })}
        >
          <FormErrorSummary errors={summaryErrors(errors, globalErrors)} />
          <fieldset>
            <legend>Avance observado</legend>
            <div className="form-grid">
              <FormSelect
                label="Momento del ciclo"
                options={Object.entries(progressionTypeLabels).map(([value, label]) => ({ value, label }))}
                {...form.register("tipo")}
                error={errors.tipo?.message}
              />
              <FormDatePickerField label="Fecha" control={form.control} name="fecha" error={errors.fecha?.message} />
              <div className="form-grid__full">
                <FormTextarea
                  label="Descripción del avance"
                  rows={5}
                  {...form.register("texto")}
                  error={errors.texto?.message}
                />
              </div>
            </div>
          </fieldset>
          <CheckboxPillboxGroup
            legend="Áreas de desarrollo"
            name="areas"
            error={errors.areas?.message}
            options={(areas.data?.data ?? []).map((area) => ({
              value: String(area.id),
              checked: selectedAreas.includes(area.id),
              onChange: () => toggleArea(area.id),
              label: area.nombre,
              description: area.lema || undefined,
            }))}
          />
          {areas.isError ? (
            <p role="alert">No fue posible cargar las áreas de desarrollo.</p>
          ) : null}
          <FormActions
            isSubmitting={mutation.isPending}
            submitLabel="Guardar registro"
          />
        </form>
      </article>
      <BackLink to=".." />
      <ConfirmationDialog
        open={withoutCycleValues !== null}
        title="Registrar sin ciclo"
        confirmLabel="Guardar sin ciclo"
        pendingLabel="Guardando…"
        isPending={mutation.isPending}
        onCancel={() => !mutation.isPending && setWithoutCycleValues(null)}
        onConfirm={() => {
          if (!withoutCycleValues) return;
          void mutation.mutateAsync({ ...withoutCycleValues, confirmar_sin_ciclo: true }).then(() => {
            toast.success("Registro guardado sin ciclo."); allowDirtyNavigation();
            navigate(`/app/personas/beneficiarios/${beneficiario}/progresiones`);
          }).catch((error: unknown) => setGlobalErrors([toApiError(error).error.message]));
        }}
      ><p>La unidad no tiene un ciclo activo. El registro quedará sin asociación a ciclo.</p></ConfirmationDialog>
    </section>
  );
}
