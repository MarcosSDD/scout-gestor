import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { FiEdit3, FiGitBranch, FiGrid, FiMapPin } from "react-icons/fi";

import { toApiError } from "../../../../api/errors";
import { DetailFields } from "../../../../shared/details/DetailFields";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { AsyncOptionSelect } from "../../../../shared/forms/AsyncOptionSelect";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { FormPage, QueryFormState } from "../../common/forms/PersonaFormLayout";
import { errorsForSummary, idFromParam } from "../../common/forms/personaFormUtils";
import { useRamasQuery } from "../../common/hooks/usePersonaQueries";
import styles from "../../common/styles/PersonaForms.module.css";
import { useAsignacionMutation } from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioDetailQuery, useUnidadesSeleccionPageLoader } from "../hooks/useBeneficiariosQueries";
import { asignacionSchema, type AsignacionFormValues } from "../schemas/beneficiariosSchemas";

export function AsignacionFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const returnTo = `/app/personas/beneficiarios/${id}`;
  const beneficiary = useBeneficiarioDetailQuery(id);
  if (beneficiary.isLoading || beneficiary.isError)
    return (
      <QueryFormState
        title="Asignar a unidad"
        isLoading={beneficiary.isLoading}
        error={beneficiary.isError ? beneficiary.error : null}
        returnTo={returnTo}
      />
    );
  if (
    !beneficiary.data?.data ||
    !beneficiary.data.meta?.permissions?.can_reassign_unit
  )
    return (
      <FormPage title="Asignar a unidad" returnTo={returnTo}>
        <p role="alert">El backend no permite reasignar esta ficha.</p>
      </FormPage>
    );

  return (
    <AsignacionForm
      beneficiarioId={id}
      beneficiary={beneficiary.data.data}
      returnTo={returnTo}
    />
  );
}

function AsignacionForm({
  beneficiarioId,
  beneficiary,
  returnTo,
}: {
  beneficiarioId: number;
  beneficiary: NonNullable<
    ReturnType<typeof useBeneficiarioDetailQuery>["data"]
  >["data"];
  returnTo: string;
}) {
  const mutation = useAsignacionMutation(beneficiarioId);
  const navigate = useNavigate();
  const ramas = useRamasQuery();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<AsignacionFormValues>({
    resolver: zodResolver(asignacionSchema),
    defaultValues: {
      rama_actual: beneficiary.rama_actual ?? 0,
      unidad: beneficiary.unidad ?? 0,
    },
  });
  const ramaId =
    useWatch({ control: form.control, name: "rama_actual" }) || undefined;
  const unidadId = useWatch({ control: form.control, name: "unidad" }) || null;
  const loadUnidades = useUnidadesSeleccionPageLoader(ramaId);
  const ramaField = form.register("rama_actual", { valueAsNumber: true });
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  const ramasOptions = ramas.data?.data ?? [];
  const currentRamaOption =
    beneficiary.rama_actual &&
    beneficiary.rama_nombre &&
    !ramasOptions.some((rama) => rama.id === beneficiary.rama_actual)
      ? [
          {
            value: String(beneficiary.rama_actual),
            label: beneficiary.rama_nombre,
          },
        ]
      : [];

  return (
    <FormPage title="Asignar a unidad" returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            if (
              values.rama_actual === beneficiary.rama_actual &&
              values.unidad === beneficiary.unidad
              ) {
                toast.info("No hay cambios en la asignación.");
                allowDirtyNavigation();
                navigate(returnTo);
              return;
            }
            await mutation.mutateAsync(values);
            toast.success("Asignación actualizada.");
            allowDirtyNavigation();
            navigate(returnTo);
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "rama_actual",
                "unidad",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <section
          className={styles.assignmentSection}
          aria-labelledby="assignment-current-title"
        >
          <SectionHeader
            id="assignment-current-title"
            title="Asignación actual"
            icon={<FiMapPin />}
          />
          <DetailFields
            items={[
              {
                label: "Rama",
                value: beneficiary.rama_nombre ?? "Sin rama asignada",
                icon: <FiGitBranch />,
              },
              {
                label: "Unidad",
                value: beneficiary.unidad_nombre ?? "Sin unidad asignada",
                icon: <FiGrid />,
              },
            ]}
          />
        </section>
        <section
          className={styles.assignmentSection}
          aria-labelledby="assignment-edit-title"
        >
          <SectionHeader
            id="assignment-edit-title"
            title="Nueva asignación"
            icon={<FiEdit3 />}
          />
          <div className={styles.assignmentCard}>
            <div className="form-grid">
              <FormSelect
                label="Rama"
                options={[
                  {
                    value: "",
                    label: ramas.isLoading
                      ? "Cargando ramas…"
                      : "Selecciona una rama",
                  },
                  ...currentRamaOption,
                  ...ramasOptions.map((item) => ({
                    value: String(item.id),
                    label: item.nombre,
                  })),
                ]}
                {...ramaField}
                onChange={(event) => {
                  ramaField.onChange(event);
                  form.setValue("unidad", 0, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                  form.clearErrors("unidad");
                }}
                error={form.formState.errors.rama_actual?.message}
              />
              <AsyncOptionSelect
                key={ramaId ?? "no-rama"}
                name="unidad"
                label="Unidad"
                value={unidadId}
                disabled={!ramaId}
                placeholder={
                  ramaId
                    ? "Buscar o seleccionar una unidad…"
                    : "Primero selecciona una rama"
                }
                initialOption={
                  beneficiary.unidad &&
                  beneficiary.unidad_nombre &&
                  ramaId === beneficiary.rama_actual
                    ? {
                        value: beneficiary.unidad,
                        label: beneficiary.unidad_nombre,
                      }
                    : null
                }
                cacheKey={ramaId}
                loadPage={loadUnidades}
                onChange={(unidad) =>
                  form.setValue("unidad", unidad, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                error={form.formState.errors.unidad?.message}
              />
            </div>
            <p className={styles.assignmentHint} role="note">
              La rama y la unidad actuales ya están seleccionadas. Cámbialas
              solo si necesitas reasignar.
            </p>
          </div>
        </section>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Guardar asignación"
        />
      </form>
    </FormPage>
  );
}
