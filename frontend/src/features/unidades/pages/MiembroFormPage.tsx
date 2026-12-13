import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FiEdit3, FiUser } from "react-icons/fi";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { ContextNote } from "../components/ContextNote";
import { PaginatedOptionPicker } from "../components/PaginatedOptionPicker";
import { SectionLabel } from "../components/SectionLabel";
import { StructuralFormPage } from "../components/StructuralFormPage";
import { StructuralState } from "../components/StructuralState";
import styles from "../components/StructuralForm.module.css";
import { useMiembroCommand } from "../hooks/useStructuralMutations";
import {
  useMiembroQuery,
  useOptionQuery,
  useSubgrupoQuery,
} from "../hooks/useStructuralQueries";
import { useServerErrors } from "../hooks/useServerErrors";
import {
  miembroSchema,
  reasignacionSchema,
  type MiembroFormValues,
  type ReasignacionFormValues,
} from "../schemas/miembroSchema";
import { asId, summary } from "../structuralFormHelpers";

export function MiembroFormPage() {
  const { miembroId, subgrupoId, unidadId } = useParams();
  const id = asId(miembroId);
  const editing = id > 0;
  const member = useMiembroQuery(id);
  const command = useMiembroCommand();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const form = useForm<MiembroFormValues | ReasignacionFormValues>({
    resolver: zodResolver(editing ? reasignacionSchema : miembroSchema),
    defaultValues: editing
      ? { subgrupo: 0 }
      : { subgrupo: asId(subgrupoId), beneficiario: 0 },
  });
  const server = useServerErrors(
    form,
    (editing ? ["subgrupo"] : ["subgrupo", "beneficiario"]) as never,
  );
  const options = useOptionQuery(
    editing ? "destinos" : "beneficiarios",
    editing ? { miembro_id: id } : { unidad_id: asId(unidadId) },
  );
  const parentSubgrupo = useSubgrupoQuery(member.data?.data.subgrupo ?? 0);
  const selected = useWatch({
    control: form.control,
    name: editing ? "subgrupo" : "beneficiario",
  });
  if (editing && member.isLoading)
    return <StructuralState message="Cargando membresía…" />;
  if (
    editing &&
    (member.isError ||
      !member.data?.data ||
      !member.data.meta?.permissions?.can_reassign)
  )
    return <StructuralState message="No puedes reasignar esta membresía." />;
  if (editing && parentSubgrupo.isLoading)
    return <StructuralState message="Cargando unidad de la membresía…" />;
  if (editing && (parentSubgrupo.isError || !parentSubgrupo.data?.data))
    return <StructuralState message="No se pudo obtener la unidad de esta membresía." />;
  const returnUnidadId =
    asId(unidadId) || parentSubgrupo.data?.data.unidad;
  async function save(values: MiembroFormValues | ReasignacionFormValues) {
    if (editing && !confirming) {
      setConfirming(true);
      return;
    }
    try {
      await command.mutateAsync({ id: editing ? id : undefined, values });
      toast.success("Membresía guardada.");
      allowDirtyNavigation();
      navigate(`/app/unidades/${returnUnidadId}`);
    } catch (error) {
      server.handle(error);
    }
  }
  return (
    <StructuralFormPage
      title={editing ? "Reasignar integrante" : "Agregar integrante"}
      dirty={form.formState.isDirty}
      backTo={`/app/unidades/${returnUnidadId}`}
      icon={<FiUser />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(save)}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        <div className={styles.formSection}>
          <SectionLabel icon={<FiEdit3 />}>Datos de la membresía</SectionLabel>
          {editing ? (
            <ContextNote icon={<FiUser />}>
              Integrante: {member.data?.data.beneficiario_persona_nombre}
            </ContextNote>
          ) : null}
          <PaginatedOptionPicker
            label={editing ? "Subgrupo de destino" : "Beneficiario"}
            value={selected || null}
            onChange={(value) =>
              form.setValue(editing ? "subgrupo" : "beneficiario", value, {
                shouldDirty: true,
              })
            }
            query={options}
            error={
              editing
                ? form.formState.errors.subgrupo?.message
                : (
                    form.formState.errors as {
                      beneficiario?: { message?: string };
                    }
                  ).beneficiario?.message
            }
          />
        </div>
        {confirming ? (
          <div className="confirm-dialog__inline" role="alert">
            <p>Confirma la reasignación entre la unidad de origen y destino.</p>
            <button type="submit" className="button button--primary">
              Confirmar reasignación
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </button>
          </div>
        ) : (
          <FormActions
            isSubmitting={command.isPending}
            submitLabel={
              editing ? "Reasignar integrante" : "Agregar integrante"
            }
          />
        )}
      </form>
    </StructuralFormPage>
  );
}
