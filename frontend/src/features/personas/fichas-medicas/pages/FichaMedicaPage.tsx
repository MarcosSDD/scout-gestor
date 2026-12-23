import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { FiActivity, FiFileText, FiHeart, FiPhone, FiUser } from "react-icons/fi";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormCheckboxGroup } from "../../../../shared/forms/FormCheckboxGroup";
import { FormDatePickerField } from "../../../../shared/forms/FormDatePicker";
import { FormErrorSummary, type FormSummaryError } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { FormTextarea } from "../../../../shared/forms/FormTextarea";
import { todayInSantiago } from "../../../../shared/forms/dateUtils";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { BackLink } from "../../../../shared/ui/BackLink";
import { useBeneficiarioDetailQuery } from "../../beneficiarios/hooks/useBeneficiariosQueries";
import { FichaMedicaAdjuntos } from "../components/FichaMedicaAdjuntos";
import { answers, diseases, isMedicalFieldVisible, medicalSections } from "../medicalFields";
import { useFichaMedicaMutation } from "../hooks/useFichaMedicaMutation";
import { useFichaMedicaDetail } from "../hooks/useFichasMedicasQueries";
import { fieldKey, fichaMedicaSchema, initialFichaMedicaValues, payloadFromValues, valuesFromFichaMedica, type FichaMedicaFormValues } from "../schemas/fichaMedicaSchema";
import styles from "../medical.module.css";

const icons = { identity: FiUser, emergency: FiPhone, health: FiActivity, mind: FiHeart, document: FiFileText };
const reference = "/app/personas/beneficiarios/";

export function FichaMedicaPage({ mode }: { mode: "create" | "edit" | "view" }) {
  const { beneficiarioId, fichaId } = useParams();
  // A route change must unmount the clinical form before rendering the next
  // beneficiary's or record's data, including unsaved local values.
  return <FichaMedicaContent key={`${mode}:${beneficiarioId}:${fichaId}`} mode={mode} />;
}

function FichaMedicaContent({ mode }: { mode: "create" | "edit" | "view" }) {
  const { beneficiarioId, fichaId } = useParams();
  const beneficiary = Number(beneficiarioId) || 0;
  const recordId = Number(fichaId) || 0;
  const returnTo = `${reference}${beneficiary}#ficha-medica`;
  const navigate = useNavigate();
  const detail = useFichaMedicaDetail(mode === "create" ? 0 : recordId);
  const beneficiaryQuery = useBeneficiarioDetailQuery(beneficiary);
  const { pending, save } = useFichaMedicaMutation(beneficiary, mode === "create" ? undefined : recordId);
  const [globalErrors, setGlobalErrors] = useState<FormSummaryError[]>([]);
  const form = useForm<FichaMedicaFormValues>({ resolver: zodResolver(fichaMedicaSchema), defaultValues: initialFichaMedicaValues() });
  const record = detail.data;
  useEffect(() => {
    if (record && !form.formState.isDirty) form.reset(valuesFromFichaMedica(record));
  }, [record, form]);
  const unsaved = useUnsavedChanges(mode !== "view" && form.formState.isDirty);
  const illnesses = useWatch({ control: form.control, name: "enfermedades" }) ?? [];
  const fieldValues = useWatch({ control: form.control, name: "fields" }) ?? {};
  const visibleFieldKeys = new Set(medicalSections.flatMap((section) => section.fields
    .filter((field) => isMedicalFieldVisible(section.key, field, fieldValues, illnesses))
    .map((field) => fieldKey(section.key, field.key))));
  const title = mode === "create" ? "Nueva ficha médica" : mode === "edit" ? "Editar ficha médica" : "Ficha médica";
  const invalidId = !beneficiary || (mode !== "create" && !recordId);
  const wrongRecord = Boolean(record && record.snapshot.beneficiario_id !== beneficiary);
  const canAccess = beneficiaryQuery.data?.meta?.permissions?.can_view_medical_records;
  const loading = mode !== "create" ? detail.loading : beneficiaryQuery.isLoading;
  const error = mode !== "create" ? detail.error : beneficiaryQuery.error;
  const message = toApiError(error).error.status === 404 ? "La ficha no existe o no está disponible." : "No fue posible cargar la ficha médica.";
  const errors = form.formState.errors;
  const summary: FormSummaryError[] = [
    ...Object.entries(errors.fields ?? {})
      .filter(([name]) => visibleFieldKeys.has(name))
      .map(([name, issue]) => ({ name: `fields.${name}`, message: issue?.message })),
    ...(["fecha_llenado", "declarante_nombre", "declarante_relacion", "declarante_telefono", "responsable_unidad_nombre", "declaracion_aceptada"] as const)
      .filter((name) => errors[name]?.message).map((name) => ({ name, message: errors[name]?.message })),
    ...(errors.contactos ? [{ message: "Revisa los contactos de emergencia." }] : []),
    ...globalErrors,
  ];

  async function submit(values: FichaMedicaFormValues) {
    if (pending || mode === "view") return;
    setGlobalErrors([]);
    try {
      const payload = payloadFromValues(values);
      const result = await save(payload, record?.updated_at);
      if (!result) return;
      toast.success("Ficha médica guardada.");
      allowDirtyNavigation();
      navigate(returnTo);
    } catch (exception) {
      const failure = toApiError(exception);
      setGlobalErrors([{ message: failure.error.status === 409
        ? "Otra persona modificó esta ficha. Tus cambios no se guardaron. Regresa a la ficha y ábrela de nuevo antes de editar."
        : failure.error.status === 400 ? "Revisa los datos de la ficha y la declaración." : failure.error.message }]);
    }
  }

  if (invalidId || wrongRecord || error || loading || (mode === "create" && !canAccess && !beneficiaryQuery.isLoading)) {
    return <section className="home-feed form-page" aria-labelledby="medical-page-title">
      <article className="home-card"><h1 id="medical-page-title">{title}</h1>
        {loading ? <p role="status">Cargando ficha médica…</p> : <p role="alert">{error ? message : "La ficha no existe o no está disponible."}</p>}
      </article><BackLink to={returnTo} />
    </section>;
  }

  return <section className="home-feed form-page" aria-labelledby="medical-page-title">
    {unsaved}
    <article className="home-card">
      <h1 id="medical-page-title">{title}</h1>
      <p className={styles.notice}>Información confidencial para la atención y seguridad en actividades. Completa cada respuesta; cuando desconozcas un dato, indica «Sin información» o «No aplica». Después de crear la ficha podrás añadir documentos privados; la firma electrónica aún no está habilitada.</p>
      <div className={styles.identity} aria-label="Datos del beneficiario, solo lectura">
        <strong>{record ? `${record.snapshot.persona.nombres} ${record.snapshot.persona.apellidos}` : `${beneficiaryQuery.data?.data?.persona.nombres ?? ""} ${beneficiaryQuery.data?.data?.persona.apellidos ?? ""}`}</strong>
        {record ? <><span>RUN: {record.snapshot.persona.rut} · Nacimiento: {record.snapshot.persona.fecha_nacimiento} · Edad al llenar: {record.snapshot.persona.edad}</span><span>Nombre social: {record.snapshot.persona.nombre_social || "Sin información"}</span><span>{record.snapshot.organizacion.grupo_nombre} · {record.snapshot.organizacion.rama_nombre} · {record.snapshot.organizacion.unidad_nombre} · {record.snapshot.organizacion.zona} · {record.snapshot.organizacion.distrito}</span></>
          : <><span>RUN: {beneficiaryQuery.data?.data?.persona.rut ?? "Se completa al guardar"} · Nacimiento: {beneficiaryQuery.data?.data?.persona.fecha_nacimiento ?? "Se completa al guardar"} · Nombre social: {beneficiaryQuery.data?.data?.persona.nombre_social || "Sin información"}</span><span>{beneficiaryQuery.data?.data?.grupo_nombre} · {beneficiaryQuery.data?.data?.rama_nombre} · {beneficiaryQuery.data?.data?.unidad_nombre}. Edad, zona y distrito se completan en el servidor al guardar.</span></>}
      </div>
      {mode === "view" ? <Link className="secondary-link" to={`${reference}${beneficiary}/fichas-medicas/${recordId}/editar`}>Editar ficha</Link> : null}
      <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
        <FormErrorSummary errors={summary} />
        <fieldset disabled={mode === "view" || pending} className={styles.sections}>
          <legend className="sr-only">Antecedentes de la ficha médica</legend>
          <fieldset className={styles.section}><legend><FiFileText aria-hidden="true" /> Fecha de llenado</legend>
            {mode === "create" ? <FormDatePickerField label="Fecha de llenado" name="fecha_llenado" control={form.control} max={todayInSantiago()} error={errors.fecha_llenado?.message} /> : <p>Fecha original: {record?.fecha_llenado} (no modificable)</p>}
          </fieldset>
          <fieldset className={styles.section}><legend><FiPhone aria-hidden="true" /> Contactos de emergencia</legend><div className={styles.grid}>
            {[0, 1].map((index) => <div key={index}><h3>Contacto {index + 1}</h3>
              <FormField label={`Nombre contacto ${index + 1}`} {...form.register(`contactos.${index}.nombre`)} error={errors.contactos?.[index]?.nombre?.message} />
              <FormField label={`Relación contacto ${index + 1}`} {...form.register(`contactos.${index}.relacion`)} error={errors.contactos?.[index]?.relacion?.message} />
              <FormField label={`Teléfono contacto ${index + 1}`} {...form.register(`contactos.${index}.telefono`)} error={errors.contactos?.[index]?.telefono?.message} />
            </div>)}
          </div></fieldset>
          {medicalSections.map((section) => {
            const Icon = icons[section.icon];
            return <fieldset className={styles.section} key={section.key}>
              <legend><Icon aria-hidden="true" /> {section.title}</legend>
              {section.key === "enfermedades" ? <FormCheckboxGroup legend="Enfermedades (selección múltiple)" options={diseases.map(([code, label]) => ({
                value: code, label, checked: illnesses.includes(code),
                onChange: () => form.setValue("enfermedades", illnesses.includes(code) ? illnesses.filter((entry) => entry !== code) : [...illnesses, code], { shouldDirty: true, shouldValidate: true }),
              }))} /> : null}
              <div className={styles.grid}>{section.fields.map((field) => {
                const key = fieldKey(section.key, field.key);
                const name = `fields.${key}` as const;
                const problem = errors.fields?.[key]?.message;
                if (!isMedicalFieldVisible(section.key, field, fieldValues, illnesses)) return null;
                const required = Boolean(field.requiredWhenVisible);
                if (field.kind === "answer" || field.kind === "select") return <FormSelect key={key} label={field.label} options={field.options ?? answers} required={required} {...form.register(name)} error={problem} />;
                if (field.kind === "textarea") return <FormTextarea key={key} label={field.label} rows={3} required={required} {...form.register(name)} error={problem} />;
                if (field.kind === "date") return <FormDatePickerField key={key} label={field.label} name={name} control={form.control} required={required} error={problem} />;
                return <FormField key={key} label={field.label} type={field.kind === "number" ? "number" : "text"} step={field.kind === "number" ? "0.01" : undefined} min={field.kind === "number" ? "0" : undefined} required={required} {...form.register(name)} error={problem} />;
              })}</div>
            </fieldset>;
          })}
          <fieldset className={styles.section}><legend><FiFileText aria-hidden="true" /> Declaración y responsables</legend>
            <p>Declaro que la información de esta ficha corresponde a la persona indicada y que la Asociación y las personas responsables de la actividad pueden tratarla exclusivamente para la gestión de la actividad, atención de emergencias, protección de la integridad y obligaciones legales. Cuando sea necesario, podrán comunicarla a prestadores de salud, servicios de emergencia y autoridades competentes.</p>
            <p>El personal que ingresa la ficha no sustituye la firma de la persona titular, tutora o apoderada. Las recetas, medicamentos e inhaladores deben acompañarse según corresponda.</p>
            <div className={styles.grid}>
              <FormField label="Nombre del titular, tutor/a o apoderado/a que declara" {...form.register("declarante_nombre")} error={errors.declarante_nombre?.message} />
              <FormField label="Relación del declarante" {...form.register("declarante_relacion")} error={errors.declarante_relacion?.message} />
              <FormField label="Teléfono de contacto del declarante" {...form.register("declarante_telefono")} error={errors.declarante_telefono?.message} />
              <FormField label="Dirigente / guiadora responsable" {...form.register("responsable_unidad_nombre")} error={errors.responsable_unidad_nombre?.message} />
            </div>
            {mode !== "view" ? <div className="form-control" id="declaracion_aceptada-field"><label>
              <input type="checkbox" {...form.register("declaracion_aceptada")} aria-invalid={Boolean(errors.declaracion_aceptada)} /> He recibido y verificado la declaración de la persona indicada para esta versión de la ficha.
            </label>{errors.declaracion_aceptada ? <p className="form-control__error">{errors.declaracion_aceptada.message}</p> : null}</div> : <p>Declaración registrada en esta versión de la ficha.</p>}
          </fieldset>
        </fieldset>
        {mode !== "view" ? <FormActions isSubmitting={pending} submitLabel={mode === "edit" ? "Guardar cambios y renovar declaración" : "Guardar ficha médica"} /> : null}
      </form>
      {record ? <FichaMedicaAdjuntos key={record.id} fichaId={record.id} /> : null}
    </article>
    <BackLink to={returnTo} label="Volver al beneficiario" />
  </section>;
}
