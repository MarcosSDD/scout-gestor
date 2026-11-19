import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { BackLink } from "../ui/BackLink";
import { toast } from "react-toastify";

import { toApiError } from "../../api/errors";
import { FormActions } from "../forms/FormActions";
import { FormErrorSummary } from "../forms/FormErrorSummary";
import { FormField } from "../forms/FormField";
import { FormSelect } from "../forms/FormSelect";
import { useUnsavedChanges } from "../forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../forms/useDirtyNavigationGuard";
import { useBeneficiarioAltaUnidadesQuery, useBeneficiarioAltaApoderadosQuery } from "./usePersonasQueries";
import { useBeneficiarioExistenteAltaMutation } from "./usePersonasMutations";
import {
  beneficiarioExistenteAltaSchema,
  type BeneficiarioExistenteAltaFormValues,
} from "./personasSchemas";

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

function errorsForSummary(errors: Record<string, unknown>, global: string[]) {
  const result: { name?: string; message?: string }[] = [];
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      if (typeof record.message === "string") result.push({ name: path, message: record.message });
      else Object.entries(record).forEach(([key, child]) => walk(child, path ? `${path}.${key}` : key));
    }
  };
  walk(errors);
  return [...result, ...global.map((message) => ({ message }))];
}

function applyServerErrors(details: unknown, setError: (name: never, error: { type: string; message: string }) => void) {
  const allowed = new Set([
    "beneficiario.rut", "beneficiario.nombres", "beneficiario.apellidos",
    "beneficiario.fecha_nacimiento", "beneficiario.sexo", "beneficiario.fecha_ingreso",
    "beneficiario.direccion", "beneficiario.telefono", "beneficiario.email", "beneficiario.unidad",
    "apoderado", "relacion.parentesco", "relacion.autoriza_salidas_terreno", "relacion.fecha_autorizacion",
    "unidad", "parentesco", "autoriza_salidas_terreno", "fecha_autorizacion",
  ]);
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) => walk(child, path ? `${path}.${key}` : key));
      return;
    }
    const message = Array.isArray(value) ? value.join(" ") : String(value ?? "");
    const field = path === "unidad" ? "beneficiario.unidad" : path === "parentesco" ? "relacion.parentesco" : path;
    if (allowed.has(path) || allowed.has(field)) setError(field as never, { type: "server", message });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}

export function BeneficiarioApoderadoExistentePage() {
  const navigate = useNavigate();
  const units = useBeneficiarioAltaUnidadesQuery();
  const mutation = useBeneficiarioExistenteAltaMutation();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const [guardianSearch, setGuardianSearch] = useState("");
  const [guardianPage, setGuardianPage] = useState(1);
  const form = useForm<BeneficiarioExistenteAltaFormValues>({
    resolver: zodResolver(beneficiarioExistenteAltaSchema),
    defaultValues: {
      beneficiario: { rut: "", nombres: "", apellidos: "", fecha_nacimiento: "", sexo: "M", direccion: "", telefono: "", email: "", fecha_ingreso: "", unidad: 0 },
      apoderado: 0,
      relacion: { parentesco: "MADRE", autoriza_salidas_terreno: false, fecha_autorizacion: "" },
    },
  });
  const selectedUnitId = useWatch({ control: form.control, name: "beneficiario.unidad" });
  const selectedGuardianId = useWatch({ control: form.control, name: "apoderado" });
  const guardians = useBeneficiarioAltaApoderadosQuery(selectedUnitId, guardianSearch, guardianPage);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  const previousUnitId = useRef(selectedUnitId);
  useEffect(() => {
    if (previousUnitId.current === selectedUnitId) return;
    previousUnitId.current = selectedUnitId;
    setGuardianSearch("");
    setGuardianPage(1);
    form.setValue("apoderado", 0, { shouldDirty: true, shouldValidate: true });
  }, [selectedUnitId, form]);
  useEffect(() => {
    if (!selectedGuardianId || guardians.isLoading || guardians.isError) return;
    if (!(guardians.data?.data ?? []).some((item) => item.id === selectedGuardianId))
      form.setValue("apoderado", 0, { shouldDirty: true, shouldValidate: true });
  }, [guardians.data, guardians.isError, guardians.isLoading, selectedGuardianId, form]);

  async function submit(values: BeneficiarioExistenteAltaFormValues) {
    setGlobalErrors([]);
    try {
      const { relacion, beneficiario, apoderado } = values;
      const { unidad, ...beneficiarioData } = beneficiario;
      const result = await mutation.mutateAsync({
        unidad,
        beneficiario: beneficiarioData,
        apoderado,
        parentesco: relacion.parentesco,
        autoriza_salidas_terreno: relacion.autoriza_salidas_terreno,
        ...(relacion.fecha_autorizacion ? { fecha_autorizacion: relacion.fecha_autorizacion } : {}),
      });
      toast.success("Beneficiario creado.");
      allowDirtyNavigation();
      navigate(`/app/personas/beneficiarios/${result.data.beneficiario.id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyServerErrors(apiError.error.details, form.setError as never);
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (units.isLoading) return <Page title="Nuevo beneficiario con apoderado existente">{unsavedChangesDialog}<p role="status">Cargando unidades autorizadas…</p></Page>;
  if (units.isError) return <Page title="Nuevo beneficiario con apoderado existente">{unsavedChangesDialog}<p role="alert">No fue posible cargar tus unidades autorizadas. Intenta nuevamente.</p></Page>;
  const options = units.data?.data ?? [];
  if (!options.length) return <Page title="Nuevo beneficiario con apoderado existente">{unsavedChangesDialog}<p role="alert">No tienes unidades autorizadas para registrar beneficiarios.</p></Page>;
  const errors = form.formState.errors;
  const guardianOptions = guardians.data?.data ?? [];
  const unit = options.find((item) => item.id === selectedUnitId);
  const unitField = form.register("beneficiario.unidad", { valueAsNumber: true });

  return <Page title="Nuevo beneficiario con apoderado existente">
    {unsavedChangesDialog}
    <p>Registra los datos del beneficiario y vincúlalo a un apoderado autorizado. No se muestran ni se envían datos de contacto del apoderado.</p>
    <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
      <FormErrorSummary errors={errorsForSummary(errors, globalErrors)} />
      <fieldset><legend>Datos del beneficiario</legend><div className="form-grid">
        <FormField label="RUT" {...form.register("beneficiario.rut")} error={errors.beneficiario?.rut?.message} />
        <FormField label="Nombres" {...form.register("beneficiario.nombres")} error={errors.beneficiario?.nombres?.message} />
        <FormField label="Apellidos" {...form.register("beneficiario.apellidos")} error={errors.beneficiario?.apellidos?.message} />
        <FormField label="Fecha de nacimiento" type="date" {...form.register("beneficiario.fecha_nacimiento")} error={errors.beneficiario?.fecha_nacimiento?.message} />
        <FormField label="Dirección" {...form.register("beneficiario.direccion")} error={errors.beneficiario?.direccion?.message} />
        <FormField label="Teléfono" type="tel" {...form.register("beneficiario.telefono")} error={errors.beneficiario?.telefono?.message} />
        <FormField label="Correo" type="email" {...form.register("beneficiario.email")} error={errors.beneficiario?.email?.message} />
        <FormSelect label="Sexo" options={sexOptions} {...form.register("beneficiario.sexo")} error={errors.beneficiario?.sexo?.message} />
        <FormField label="Fecha de ingreso" type="date" {...form.register("beneficiario.fecha_ingreso")} error={errors.beneficiario?.fecha_ingreso?.message} />
        <FormSelect label="Unidad autorizada" options={options.map((item) => ({ value: String(item.id), label: `${item.nombre} · ${item.grupo_nombre} · ${item.rama_nombre}` }))} {...unitField} onChange={(event) => { unitField.onChange(event); }} error={errors.beneficiario?.unidad?.message} hint={unit ? `Rama derivada: ${unit.rama_nombre}.` : "La rama se derivará de esta unidad."} />
      </div></fieldset>
      <fieldset><legend>Apoderado existente</legend>
        <FormField id="guardian-search" label="Buscar por nombre" value={guardianSearch} onChange={(event) => { setGuardianSearch(event.target.value); setGuardianPage(1); }} disabled={!selectedUnitId} hint="Solo aparecen apoderados autorizados para la unidad seleccionada." />
        {!selectedUnitId ? <p role="status">Selecciona una unidad para buscar apoderados.</p> : guardians.isLoading ? <p role="status">Cargando apoderados…</p> : guardians.isError ? <p role="alert">No fue posible cargar los apoderados autorizados.</p> : guardianOptions.length === 0 ? <p role="status">No hay apoderados autorizados que coincidan con la búsqueda.</p> : <div role="radiogroup" aria-label="Apoderados autorizados" aria-invalid={Boolean(errors.apoderado)} aria-describedby={errors.apoderado ? "apoderado-error" : undefined} className="form-option-list">
          {guardianOptions.map((item) => <label key={item.id} className="form-option"><input type="radio" name="apoderado-option" value={item.id} checked={selectedGuardianId === item.id} onChange={() => form.setValue("apoderado", item.id, { shouldDirty: true, shouldValidate: true })} /> {item.nombre_completo}</label>)}
        </div>}
        {selectedUnitId && !guardians.isLoading && !guardians.isError ? <div className="assignment-pagination"><span>Página {guardianPage}</span><button type="button" disabled={!guardians.data?.meta?.previous} onClick={() => setGuardianPage((page) => Math.max(1, page - 1))}>Anterior</button><button type="button" disabled={!guardians.data?.meta?.next} onClick={() => setGuardianPage((page) => page + 1)}>Más apoderados</button></div> : null}
        {errors.apoderado?.message ? <p id="apoderado-error" className="form-control__error" role="alert">{errors.apoderado.message}</p> : null}
      </fieldset>
      <fieldset><legend>Relación y autorización</legend><div className="form-grid">
        <FormSelect label="Parentesco" options={relationOptions} {...form.register("relacion.parentesco")} error={errors.relacion?.parentesco?.message} />
        <FormField label="Fecha de autorización" type="date" {...form.register("relacion.fecha_autorizacion")} error={errors.relacion?.fecha_autorizacion?.message} />
        <label className="form-checkbox"><input type="checkbox" {...form.register("relacion.autoriza_salidas_terreno")} /> Autoriza salidas a terreno</label>
      </div></fieldset>
      <FormActions isSubmitting={mutation.isPending} submitLabel="Crear beneficiario" />
    </form>
  </Page>;
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return <section className="home-feed form-page" aria-labelledby="form-title"><BackLink to="/app/personas/beneficiarios" /><article className="home-card"><h1 id="form-title">{title}</h1>{children}</article></section>;
}
