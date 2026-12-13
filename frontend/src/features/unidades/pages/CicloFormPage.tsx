import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../shared/forms/FormField";
import { FormDatePickerField } from "../../../shared/forms/FormDatePicker";
import { FormTextarea } from "../../../shared/forms/FormTextarea";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { BackLink } from "../../../shared/ui/BackLink";
import { toApiError } from "../../../api/errors";
import { useCicloCommand } from "../hooks/useStructuralMutations";
import { useCicloQuery } from "../hooks/useStructuralQueries";
import { cicloSchema, type CicloFormValues } from "../schemas/cicloSchema";

const asId = (value?: string) => Number(value) || 0;

export function CicloFormPage() {
  const { unidadId, cicloId } = useParams();
  const unidad = asId(unidadId);
  const ciclo = asId(cicloId);
  const editing = ciclo > 0;
  const detail = useCicloQuery(ciclo);
  const command = useCicloCommand();
  const navigate = useNavigate();
  const form = useForm<CicloFormValues>({
    resolver: zodResolver(cicloSchema),
    defaultValues: { unidad, fecha_inicio: "", fecha_termino: "", enfasis: "", observaciones_inicio: "" },
  });
  useEffect(() => {
    const value = detail.data?.data;
    if (value) form.reset({ unidad: value.unidad, fecha_inicio: value.fecha_inicio, fecha_termino: value.fecha_termino, enfasis: value.enfasis, observaciones_inicio: value.observaciones_inicio });
  }, [detail.data, form]);
  const backTo = `/app/unidades/${unidad}#ciclos`;
  if (!unidad || (editing && detail.isLoading)) return <p role="status">Cargando ciclo…</p>;
  if (editing && (detail.isError || !detail.data?.data)) return <p role="alert">El ciclo no está disponible.</p>;
  return <section className="home-feed form-page" aria-labelledby="ciclo-form-title"><article className="home-card">
    <h1 id="ciclo-form-title">{editing ? "Editar ciclo" : "Nuevo ciclo"}</h1>
    <form className="domain-form" noValidate onSubmit={form.handleSubmit(async (values) => {
      try {
        await command.mutateAsync({ id: editing ? ciclo : undefined, values });
        toast.success("Ciclo guardado."); allowDirtyNavigation(); navigate(backTo);
      } catch (error) { form.setError("root", { message: toApiError(error).error.message }); }
    })}>
      <FormErrorSummary errors={form.formState.errors.root ? [{ message: form.formState.errors.root.message }] : []} />
      <div className="form-grid">
        <FormDatePickerField label="Fecha de inicio" control={form.control} name="fecha_inicio" error={form.formState.errors.fecha_inicio?.message} />
        <FormDatePickerField label="Fecha de término" control={form.control} name="fecha_termino" error={form.formState.errors.fecha_termino?.message} />
        <FormField label="Énfasis" {...form.register("enfasis")} error={form.formState.errors.enfasis?.message} />
        <FormTextarea label="Observaciones de inicio" rows={5} {...form.register("observaciones_inicio")} error={form.formState.errors.observaciones_inicio?.message} />
      </div>
      <FormActions isSubmitting={command.isPending} submitLabel="Guardar ciclo" />
    </form>
  </article><BackLink to={backTo} label="Volver a ciclos" /></section>;
}
