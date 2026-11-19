import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../api/errors";
import { FormActions } from "../forms/FormActions";
import { FormErrorSummary } from "../forms/FormErrorSummary";
import { FormField } from "../forms/FormField";
import { FormSelect } from "../forms/FormSelect";
import { useUnsavedChanges } from "../forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../forms/useDirtyNavigationGuard";
import { BackLink } from "../ui/BackLink";
import { apoderadoAltaSchema, type ApoderadoAltaFormValues } from "./personasSchemas";
import { useApoderadoAltaMutation } from "./usePersonasMutations";
import { useApoderadoAltaBeneficiariosQuery } from "./usePersonasQueries";

const relationOptions = [
  { value: "PADRE", label: "Padre" },
  { value: "MADRE", label: "Madre" },
  { value: "TUTOR", label: "Tutor" },
  { value: "ABUELO", label: "Abuelo/a" },
  { value: "OTRO", label: "Otro" },
];
const sexOptions = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
  { value: "NB", label: "No binario" },
  { value: "OT", label: "Otro" },
];

function validId(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function errorSummary(errors: unknown, global: string[]) {
  const result: { name?: string; message?: string }[] = [];
  const visit = (value: unknown, path = "") => {
    if (Array.isArray(value)) return value.forEach((item, index) => visit(item, `${path}.${index}`));
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      if (typeof record.message === "string") result.push({ name: path, message: record.message });
      else Object.entries(record).forEach(([key, item]) => visit(item, path ? `${path}.${key}` : key));
    }
  };
  visit(errors);
  return [...result, ...global.map((message) => ({ message }))];
}

function applyServerErrors(details: unknown, setError: ReturnType<typeof useForm<ApoderadoAltaFormValues>>["setError"]) {
  const global: string[] = [];
  const visit = (value: unknown, path = "") => {
    if (Array.isArray(value)) {
      if (value.every((item) => typeof item === "string")) {
        const message = value.join(" ");
        if (path.startsWith("apoderado.") || /^relaciones\.\d+\./.test(path) || path === "relaciones")
          setError(path as never, { type: "server", message });
        else global.push(message);
        return;
      }
      value.forEach((item, index) => visit(item, `${path}.${index}`));
      return;
    }
    if (value && typeof value === "object") {
      Object.entries(value as Record<string, unknown>).forEach(([key, item]) => visit(item, path ? `${path}.${key}` : key));
      return;
    }
    const message = String(value ?? "");
    if (!message) return;
    if (path.startsWith("apoderado.") || /^relaciones\.\d+\./.test(path) || path === "relaciones")
      setError(path as never, { type: "server", message });
    else global.push(message);
  };
  visit(details);
  return global;
}

export function ApoderadoAltaPage() {
  const navigate = useNavigate();
  const contextBeneficiarioId = validId(useParams().beneficiarioId);
  const returnTo = contextBeneficiarioId
    ? `/app/personas/beneficiarios/${contextBeneficiarioId}`
    : "/app/personas/apoderados";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedNames, setSelectedNames] = useState<Record<number, string>>({});
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const mutation = useApoderadoAltaMutation();
  const form = useForm<ApoderadoAltaFormValues>({
    resolver: zodResolver(apoderadoAltaSchema),
    defaultValues: {
      apoderado: { rut: "", nombres: "", apellidos: "", fecha_nacimiento: "", sexo: "M", direccion: "", telefono: "", email: "" },
      relaciones: contextBeneficiarioId
        ? [{ beneficiario: contextBeneficiarioId, parentesco: "MADRE", autoriza_salidas_terreno: false, fecha_autorizacion: "" }]
        : [],
    },
  });
  const relations = useFieldArray({ control: form.control, name: "relaciones" });
  const selected = useWatch({ control: form.control, name: "relaciones" }) ?? [];
  const beneficiaries = useApoderadoAltaBeneficiariosQuery(search, page);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  const selectedIds = new Set(selected.map((relation) => relation.beneficiario));

  function addBeneficiario(id: number, name: string) {
    if (selectedIds.has(id)) return;
    setSelectedNames((names) => ({ ...names, [id]: name }));
    relations.append({ beneficiario: id, parentesco: "MADRE", autoriza_salidas_terreno: false, fecha_autorizacion: "" });
  }

  async function submit(values: ApoderadoAltaFormValues) {
    if (mutation.isPending) return;
    setGlobalErrors([]);
    try {
      const { email, ...apoderado } = values.apoderado;
      const result = await mutation.mutateAsync({
        apoderado: {
          ...apoderado,
          ...(email ? { email } : {}),
        },
        relaciones: values.relaciones.map(({ fecha_autorizacion, ...relation }) => ({
          ...relation,
          ...(fecha_autorizacion ? { fecha_autorizacion } : {}),
        })),
      });
      toast.success("Apoderado creado.");
      allowDirtyNavigation();
      navigate(contextBeneficiarioId ? returnTo : `/app/personas/apoderados/${result.data.apoderado.id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyServerErrors(apiError.error.details, form.setError);
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  const errors = form.formState.errors;
  const options = beneficiaries.data?.data ?? [];
  return <Page title="Nuevo apoderado" returnTo={returnTo}>
    {unsavedChangesDialog}
    <p>Registra un apoderado y las relaciones con sus beneficiarios. Los resultados solo muestran nombres.</p>
    <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
      <FormErrorSummary errors={errorSummary(errors, globalErrors)} />
      <fieldset><legend>Datos del apoderado</legend><div className="form-grid">
        <FormField label="RUT" {...form.register("apoderado.rut")} error={errors.apoderado?.rut?.message} />
        <FormField label="Nombres" {...form.register("apoderado.nombres")} error={errors.apoderado?.nombres?.message} />
        <FormField label="Apellidos" {...form.register("apoderado.apellidos")} error={errors.apoderado?.apellidos?.message} />
        <FormField label="Fecha de nacimiento" type="date" {...form.register("apoderado.fecha_nacimiento")} error={errors.apoderado?.fecha_nacimiento?.message} />
        <FormSelect label="Sexo" options={sexOptions} {...form.register("apoderado.sexo")} error={errors.apoderado?.sexo?.message} />
        <FormField label="Dirección" {...form.register("apoderado.direccion")} error={errors.apoderado?.direccion?.message} />
        <FormField label="Teléfono" type="tel" {...form.register("apoderado.telefono")} error={errors.apoderado?.telefono?.message} />
        <FormField label="Correo" type="email" {...form.register("apoderado.email")} error={errors.apoderado?.email?.message} />
      </div></fieldset>
      <fieldset><legend>Beneficiarios y autorizaciones</legend>
        <FormField label="Buscar beneficiario por nombre" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        {beneficiaries.isLoading ? <p role="status">Cargando beneficiarios…</p> : beneficiaries.isError ? <p role="alert">No fue posible cargar los beneficiarios disponibles.</p> : options.length === 0 ? <p role="status">No hay beneficiarios que coincidan con la búsqueda.</p> : <div className="form-option-list" aria-label="Beneficiarios disponibles">
          {options.map((item) => <label className="form-option" key={item.id}><input type="checkbox" checked={selectedIds.has(item.id)} disabled={selectedIds.has(item.id)} onChange={() => addBeneficiario(item.id, item.nombre_completo)} /> {item.nombre_completo}</label>)}
        </div>}
        {!beneficiaries.isLoading && !beneficiaries.isError ? <div className="assignment-pagination"><span>Página {page}</span><button type="button" disabled={!beneficiaries.data?.meta?.previous} onClick={() => setPage((current) => Math.max(1, current - 1))}>Anterior</button><button type="button" disabled={!beneficiaries.data?.meta?.next} onClick={() => setPage((current) => current + 1)}>Más beneficiarios</button></div> : null}
        {errors.relaciones?.message ? <p className="form-control__error" role="alert">{errors.relaciones.message}</p> : null}
        {relations.fields.map((field, index) => <section key={field.id} className="form-option" aria-label={`Relación ${index + 1}`}>
          <strong>{selectedNames[field.beneficiario] ?? (field.beneficiario === contextBeneficiarioId ? "Beneficiario seleccionado" : "Beneficiario seleccionado")}</strong>
          <div className="form-grid">
            <FormSelect label="Parentesco" options={relationOptions} {...form.register(`relaciones.${index}.parentesco`)} error={errors.relaciones?.[index]?.parentesco?.message} />
            <FormField label="Fecha de autorización" type="date" {...form.register(`relaciones.${index}.fecha_autorizacion`)} error={errors.relaciones?.[index]?.fecha_autorizacion?.message} />
            <label className="form-checkbox"><input type="checkbox" {...form.register(`relaciones.${index}.autoriza_salidas_terreno`)} /> Autoriza salidas a terreno</label>
          </div>
          {field.beneficiario === contextBeneficiarioId ? <p>Este beneficiario está vinculado desde su ficha.</p> : <button type="button" onClick={() => relations.remove(index)}>Quitar beneficiario</button>}
        </section>)}
      </fieldset>
      <FormActions isSubmitting={mutation.isPending} submitLabel="Crear apoderado" />
    </form>
  </Page>;
}

function Page({ title, children, returnTo }: { title: string; children: ReactNode; returnTo: string }) {
  return <section className="home-feed form-page" aria-labelledby="form-title"><BackLink to={returnTo} /><article className="home-card"><h1 id="form-title">{title}</h1>{children}</article></section>;
}
