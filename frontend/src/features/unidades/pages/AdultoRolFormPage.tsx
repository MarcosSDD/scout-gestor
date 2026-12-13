import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FiEdit3, FiInfo, FiUserCheck } from "react-icons/fi";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { AsyncOptionSelect } from "../../../shared/forms/AsyncOptionSelect";
import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormSelect } from "../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { ConfirmationDialog } from "../../../shared/ui/ConfirmationDialog";
import { ContextNote } from "../components/ContextNote";
import { SectionLabel } from "../components/SectionLabel";
import { StructuralFormPage } from "../components/StructuralFormPage";
import { StructuralState } from "../components/StructuralState";
import styles from "../components/StructuralForm.module.css";
import {
  useAdultoRolCommand,
  useResponsableRelevoCommand,
} from "../hooks/useStructuralMutations";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
  useOptionPageLoader,
} from "../hooks/useStructuralQueries";
import { useServerErrors } from "../hooks/useServerErrors";
import {
  adultoUnidadSchema,
  type AdultoUnidadFormValues,
} from "../schemas/adultoUnidadSchema";
import { asId, summary } from "../structuralFormHelpers";

export function AdultoRolFormPage() {
  const { asignacionId, unidadId } = useParams();
  const id = asId(asignacionId);
  const editing = id > 0;
  const detail = useAdultoRolQuery(id);
  const command = useAdultoRolCommand();
  const relevo = useResponsableRelevoCommand();
  const navigate = useNavigate();
  const form = useForm<AdultoUnidadFormValues>({
    resolver: zodResolver(adultoUnidadSchema),
    defaultValues: { unidad: asId(unidadId), adulto: 0, rol: "ASISTENTE" },
  });
  const server = useServerErrors(form, ["unidad", "adulto", "rol"]);
  const adultOptionsLoader = useOptionPageLoader("adultos", {
    unidad_id: editing ? detail.data?.data.unidad : asId(unidadId),
  });
  const adult = useWatch({ control: form.control, name: "adulto" });
  const unitRoles = useAdultoRolesQuery({
    unidad_id: editing ? detail.data?.data.unidad : asId(unidadId),
  });
  const [confirmingHandoff, setConfirmingHandoff] = useState(false);
  const currentResponsible = (unitRoles.data?.data ?? []).find(
    (assignment) => assignment.rol === "RESPONSABLE",
  );
  useEffect(() => {
    const assignment = detail.data?.data;
    if (assignment)
      form.reset({
        unidad: assignment.unidad,
        adulto: assignment.adulto,
        rol: assignment.rol as AdultoUnidadFormValues["rol"],
      });
  }, [detail.data, form]);
  if (editing && detail.isLoading)
    return <StructuralState message="Cargando asignación…" />;
  if (
    editing &&
    (detail.isError ||
      !detail.data?.data ||
      !detail.data.meta?.permissions?.can_edit_role)
  )
    return <StructuralState message="No puedes editar esta asignación." />;
  return (
    <StructuralFormPage
      title={editing ? "Editar rol adulto" : "Asignar adulto"}
      dirty={form.formState.isDirty}
      backTo={`/app/unidades/${
        editing ? detail.data?.data.unidad : asId(unidadId)
      }`}
      icon={<FiUserCheck />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          if (
            editing &&
            values.rol === "RESPONSABLE" &&
            currentResponsible &&
            currentResponsible.adulto !== values.adulto
          ) {
            setConfirmingHandoff(true);
            return;
          }
          try {
            const response = (await command.mutateAsync({
              id: editing ? id : undefined,
              values,
            })) as { data?: { unidad?: number } };
            toast.success("Asignación guardada.");
            allowDirtyNavigation();
            navigate(
              `/app/unidades/${
                response.data?.unidad ??
                detail.data?.data.unidad ??
                asId(unidadId)
              }`,
            );
          } catch (error) {
            server.handle(error);
          }
        })}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        <div className={styles.formSection}>
          <SectionLabel icon={<FiEdit3 />}>Rol de la unidad</SectionLabel>
          {editing ? (
            <ContextNote icon={<FiUserCheck />}>
              Adulto: {detail.data?.data.adulto_persona_nombre}
            </ContextNote>
          ) : (
            <>
              <AsyncOptionSelect
                name="adulto"
                label="Adulto"
                value={adult || null}
                onChange={(value) =>
                  form.setValue("adulto", value, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                loadPage={adultOptionsLoader}
                cacheKey={asId(unidadId)}
                error={form.formState.errors.adulto?.message}
              />
              <ContextNote icon={<FiInfo />}>
                Solo se muestran adultos sin unidad asignada. Para cambiar la
                unidad de un adulto existente, edita su ficha.
              </ContextNote>
            </>
          )}
          <FormSelect
            label="Rol"
            options={[
              { value: "RESPONSABLE", label: "Responsable" },
              { value: "ASISTENTE", label: "Asistente" },
              { value: "COLABORADOR", label: "Colaborador" },
            ]}
            {...form.register("rol")}
            error={form.formState.errors.rol?.message}
          />
        </div>
        <FormActions
          isSubmitting={command.isPending || relevo.isPending}
          submitLabel="Guardar"
        />
      </form>
      <ConfirmationDialog
        open={confirmingHandoff}
        title="Cambiar responsable de la unidad"
        confirmLabel="Confirmar cambio"
        pendingLabel="Cambiando…"
        isPending={relevo.isPending}
        onCancel={() => setConfirmingHandoff(false)}
        onConfirm={() => {
          if (!currentResponsible) return;
          relevo.mutate(
            {
              unidadId: detail.data?.data.unidad ?? asId(unidadId),
              nuevoResponsableAdultoId:
                detail.data?.data.adulto ?? adult,
              responsableActualAdultoId: currentResponsible.adulto,
            },
            {
              onSuccess: (response) => {
                toast.success("Responsable de unidad relevado.");
                allowDirtyNavigation();
                navigate(`/app/unidades/${response.data.unidad}`);
              },
              onError: (error) => server.handle(error),
            },
          );
        }}
      >
        <p>
          {detail.data?.data.adulto_persona_nombre ?? "Esta persona"} será
          responsable.{" "}
          {currentResponsible?.adulto_persona_nombre ?? "El responsable actual"}{" "}
          pasará a Asistente.
        </p>
      </ConfirmationDialog>
    </StructuralFormPage>
  );
}
