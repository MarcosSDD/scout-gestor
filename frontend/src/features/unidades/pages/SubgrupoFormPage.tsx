import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FiEdit3, FiGrid, FiInfo } from "react-icons/fi";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../shared/forms/FormField";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { ContextNote } from "../components/ContextNote";
import { PaginatedOptionPicker } from "../components/PaginatedOptionPicker";
import { SectionLabel } from "../components/SectionLabel";
import { StructuralFormPage } from "../components/StructuralFormPage";
import { StructuralState } from "../components/StructuralState";
import styles from "../components/StructuralForm.module.css";
import { useSubgrupoCommand } from "../hooks/useStructuralMutations";
import {
  useOptionQuery,
  useSubgrupoQuery,
} from "../hooks/useStructuralQueries";
import { useServerErrors } from "../hooks/useServerErrors";
import {
  subgrupoSchema,
  type SubgrupoFormValues,
} from "../schemas/subgrupoSchema";
import { asId, summary } from "../structuralFormHelpers";

export function SubgrupoFormPage() {
  const { subgrupoId, unidadId } = useParams();
  const id = asId(subgrupoId);
  const editing = id > 0;
  const detail = useSubgrupoQuery(id);
  const command = useSubgrupoCommand();
  const navigate = useNavigate();
  const form = useForm<SubgrupoFormValues>({
    resolver: zodResolver(subgrupoSchema),
    defaultValues: { unidad: asId(unidadId), nombre: "", lider_juvenil: null },
  });
  const server = useServerErrors(form, ["unidad", "nombre", "lider_juvenil"]);
  const leaderOptions = useOptionQuery("beneficiarios", { subgrupo_id: id });
  const leader = useWatch({ control: form.control, name: "lider_juvenil" });
  useEffect(() => {
    const subgroup = detail.data?.data;
    if (subgroup) form.reset(subgroup);
  }, [detail.data, form]);
  if (editing && detail.isLoading)
    return <StructuralState message="Cargando subgrupo…" />;
  if (editing && (detail.isError || !detail.data?.data))
    return (
      <StructuralState message="El subgrupo no está disponible o no tienes acceso." />
    );
  if (editing && !detail.data?.meta?.permissions?.can_assign_leader)
    return (
      <StructuralState message="El backend no permite editar este subgrupo." />
    );
  return (
    <StructuralFormPage
      title={editing ? "Editar subgrupo" : "Nuevo subgrupo"}
      dirty={form.formState.isDirty}
      icon={<FiGrid />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            const response = (await command.mutateAsync({
              id: editing ? id : undefined,
              values,
            })) as { data?: { unidad?: number } };
            toast.success("Subgrupo guardado.");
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
          <SectionLabel icon={<FiEdit3 />}>Datos del subgrupo</SectionLabel>
          <FormField
            label="Nombre"
            {...form.register("nombre")}
            error={form.formState.errors.nombre?.message}
          />
          {editing ? (
            <PaginatedOptionPicker
              label="Líder juvenil"
              value={leader}
              onChange={(value) =>
                form.setValue("lider_juvenil", value, { shouldDirty: true })
              }
              query={leaderOptions}
              error={form.formState.errors.lider_juvenil?.message}
            />
          ) : (
            <ContextNote icon={<FiInfo />}>
              El liderazgo se asigna después de crear el subgrupo y agregar
              integrantes.
            </ContextNote>
          )}
        </div>
        <FormActions isSubmitting={command.isPending} submitLabel="Guardar" />
      </form>
    </StructuralFormPage>
  );
}
