import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch, type UseFormSetError } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { toApiError } from "../../api/errors";
import { FormActions } from "../forms/FormActions";
import { applyDrfErrors } from "../forms/applyDrfErrors";
import { FormErrorSummary } from "../forms/FormErrorSummary";
import { FormField } from "../forms/FormField";
import { FormFileInput } from "../forms/FormFileInput";
import { FormSelect } from "../forms/FormSelect";
import { useUnsavedChanges } from "../forms/useUnsavedChanges";
import { useAuth } from "../auth/useAuth";
import {
  asignacionSchema,
  beneficiarioSchema,
  certificadoSchema,
  personaSchema,
  type AsignacionFormValues,
  type BeneficiarioFormValues,
  beneficiarioAltaSchema,
  type BeneficiarioAltaFormValues,
  type CertificadoFormValues,
  type PersonaFormValues,
} from "./personasSchemas";
import {
  useAdultoDetailQuery,
  useBeneficiarioDetailQuery,
  usePersonaDetailQuery,
} from "./usePersonasQueries";
import {
  useAsignacionMutation,
  useBeneficiarioMutation,
  useCertificadoMutation,
  usePersonaMutation,
  useRamasQuery,
  useUnidadesSeleccionQuery,
  useBeneficiarioAltaMutation,
} from "./usePersonasMutations";
import { useBeneficiarioAltaUnidadesQuery } from "./usePersonasQueries";

const idFromParam = (value?: string) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
const errorsForSummary = (
  errors: Record<string, { message?: string }>,
  global: string[],
) => [
  ...Object.entries(errors).map(([name, error]) => ({
    name,
    message: error.message,
  })),
  ...global.map((message) => ({ message })),
];
function FormPage({
  title,
  children,
  returnTo = "..",
}: {
  title: string;
  children: ReactNode;
  returnTo?: string;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <Link className="grupos-back-link" to={returnTo}>
        Volver
      </Link>
      <article className="home-card">
        <h1 id="form-title">{title}</h1>
        {children}
      </article>
    </section>
  );
}
function QueryFormState({
  title,
  isLoading,
  error,
  returnTo = "..",
}: {
  title: string;
  isLoading: boolean;
  error: unknown;
  returnTo?: string;
}) {
  if (isLoading)
    return (
      <FormPage title={title} returnTo={returnTo}>
        <p role="status">Cargando ficha…</p>
      </FormPage>
    );
  if (!error) return null;
  const apiError = toApiError(error);
  const status = apiError.error.status;
  const message =
    status === 403
      ? "El backend no permite editar esta ficha."
      : status === 404
        ? "La ficha no existe o ya no está disponible."
        : apiError.error.message;
  return (
    <FormPage title={title} returnTo={returnTo}>
      <p role="alert">{message}</p>
    </FormPage>
  );
}

export function PersonaFormPage() {
  const routePersonaId = idFromParam(useParams().personaId);
  const { user } = useAuth();
  const personaId = routePersonaId || user?.persona_id || 0;
  const isOwnProfile = !routePersonaId;
  const returnTo = isOwnProfile ? "/app/perfil" : "..";
  const query = usePersonaDetailQuery(personaId);
  const mutation = usePersonaMutation(personaId);
  const navigate = useNavigate();
  const [preview, setPreview] = useState<string | null>(null);
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<PersonaFormValues>({
    resolver: zodResolver(personaSchema),
    defaultValues: {
      nombres: "",
      apellidos: "",
      fecha_nacimiento: "",
      sexo: "",
      direccion: "",
      telefono: "",
      email: "",
    },
  });
  const persona = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const backendDenied = permissions?.can_edit === false;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canPhoto = Boolean(permissions?.can_replace_photo);
  useEffect(() => {
    if (!persona) return;
    form.reset({
      nombres: persona.nombres ?? "",
      apellidos: persona.apellidos ?? "",
      fecha_nacimiento: persona.fecha_nacimiento ?? "",
      sexo:
        persona.sexo === "M" ||
        persona.sexo === "F" ||
        persona.sexo === "NB" ||
        persona.sexo === "OT"
          ? persona.sexo
          : "",
      direccion: persona.direccion ?? "",
      telefono: persona.telefono ?? "",
      email: persona.email ?? "",
      foto: undefined,
    });
  }, [form, persona]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useUnsavedChanges(form.formState.isDirty);
  if (!personaId)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        <p role="alert">Tu cuenta no tiene una persona asociada.</p>
      </FormPage>
    );
  if (query.isLoading || query.isError)
    return (
      <QueryFormState
        title="Editar persona"
        returnTo={returnTo}
        isLoading={query.isLoading}
        error={query.isError ? query.error : null}
      />
    );
  if (backendDenied)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  if (!persona)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        <p role="alert">La ficha no está disponible.</p>
      </FormPage>
    );
  const errors = form.formState.errors;
  async function submit(values: PersonaFormValues) {
    const payload = {
      ...(canIdentity
        ? {
            nombres: values.nombres,
            apellidos: values.apellidos,
            fecha_nacimiento: values.fecha_nacimiento,
            sexo: values.sexo,
          }
        : {}),
      ...(canContact
        ? {
            direccion: values.direccion,
            telefono: values.telefono,
            email: values.email,
          }
        : {}),
      ...(canPhoto && values.foto instanceof File ? { foto: values.foto } : {}),
    };
    try {
      await mutation.mutateAsync(payload);
      toast.success("Persona actualizada.");
      navigate(returnTo);
    } catch (error) {
      const apiError = toApiError(error);
      setGlobalErrors(
        applyDrfErrors(apiError.error.details, form.setError, [
          "nombres",
          "apellidos",
          "fecha_nacimiento",
          "sexo",
          "direccion",
          "telefono",
          "email",
          "foto",
        ]),
      );
    }
  }
  return (
    <FormPage title="Editar persona" returnTo={returnTo}>
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormErrorSummary errors={errorsForSummary(errors, globalErrors)} />
        <div className="form-grid">
          {canIdentity ? (
            <>
              <FormField
                label="Nombres"
                {...form.register("nombres")}
                error={errors.nombres?.message}
              />
              <FormField
                label="Apellidos"
                {...form.register("apellidos")}
                error={errors.apellidos?.message}
              />
              <FormField
                label="Fecha de nacimiento"
                type="date"
                {...form.register("fecha_nacimiento")}
                error={errors.fecha_nacimiento?.message}
              />
              <FormSelect
                label="Sexo"
                options={[
                  { value: "M", label: "Masculino" },
                  { value: "F", label: "Femenino" },
                  { value: "NB", label: "No binario" },
                  { value: "OT", label: "Otro" },
                ]}
                {...form.register("sexo")}
                error={errors.sexo?.message}
              />
            </>
          ) : null}
          {canContact ? (
            <>
              <FormField
                label="Correo"
                type="email"
                {...form.register("email")}
                error={errors.email?.message}
              />
              <FormField
                label="Teléfono"
                type="tel"
                {...form.register("telefono")}
                error={errors.telefono?.message}
              />
              <FormField
                label="Dirección"
                {...form.register("direccion")}
                error={errors.direccion?.message}
              />
            </>
          ) : null}
          {canPhoto ? (
            <FormFileInput
              label="Foto"
              name="foto"
              accept="image/jpeg,image/png,image/webp"
              hint="JPG, PNG o WebP; máximo 2 MB."
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                form.setValue("foto", file, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                setPreview((current) => {
                  if (current) URL.revokeObjectURL(current);
                  return file ? URL.createObjectURL(file) : null;
                });
              }}
              error={errors.foto?.message}
            />
          ) : null}
        </div>
        {preview ? (
          <img
            className="photo-preview"
            src={preview}
            alt="Vista previa de la foto seleccionada"
          />
        ) : null}
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Guardar cambios"
        >
          <Link className="secondary-link" to={returnTo}>
            Cancelar
          </Link>
        </FormActions>
      </form>
    </FormPage>
  );
}

const altaFieldPaths = [
  "beneficiario.rut", "beneficiario.nombres", "beneficiario.apellidos", "beneficiario.fecha_nacimiento",
  "beneficiario.sexo", "beneficiario.fecha_ingreso", "beneficiario.unidad",
  "beneficiario.direccion", "beneficiario.telefono", "beneficiario.email",
  "apoderado.rut", "apoderado.nombres", "apoderado.apellidos", "apoderado.fecha_nacimiento",
  "apoderado.sexo", "apoderado.email", "apoderado.telefono", "apoderado.direccion",
  "relacion.parentesco", "relacion.autoriza_salidas_terreno", "relacion.fecha_autorizacion",
  "unidad", "parentesco", "autoriza_salidas_terreno", "fecha_autorizacion",
] as const;

// Kept beside the composed form so server paths and RHF paths cannot drift.
// eslint-disable-next-line react-refresh/only-export-components
export function applyAltaServerErrors(
  details: unknown,
  setError: UseFormSetError<BeneficiarioAltaFormValues>,
) {
  const flat: Record<string, unknown> = {};
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
    } else flat[path] = value;
  };
  walk(details);
  const global: string[] = [];
  for (const [path, value] of Object.entries(flat)) {
    const message = Array.isArray(value)
      ? value.join(" ")
      : String(value ?? "");
    const fieldPath =
      path === "unidad"
        ? "beneficiario.unidad"
        : path === "parentesco"
          ? "relacion.parentesco"
          : path === "autoriza_salidas_terreno"
            ? "relacion.autoriza_salidas_terreno"
            : path === "fecha_autorizacion"
              ? "relacion.fecha_autorizacion"
              : path;
    if (
      altaFieldPaths.includes(path as (typeof altaFieldPaths)[number]) ||
      altaFieldPaths.includes(fieldPath as (typeof altaFieldPaths)[number])
    )
      setError(fieldPath as never, { type: "server", message });
    else if (message) global.push(message);
  }
  return global;
}

export function NuevoBeneficiarioPage() {
  const navigate = useNavigate();
  const units = useBeneficiarioAltaUnidadesQuery();
  const mutation = useBeneficiarioAltaMutation();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<BeneficiarioAltaFormValues>({
    resolver: zodResolver(beneficiarioAltaSchema),
    defaultValues: {
      beneficiario: { rut: "", nombres: "", apellidos: "", fecha_nacimiento: "", sexo: "M", direccion: "", telefono: "", fecha_ingreso: "", unidad: 0 },
      apoderado: { rut: "", nombres: "", apellidos: "", fecha_nacimiento: "", sexo: "M", direccion: "", telefono: "", email: "" },
      relacion: { parentesco: "MADRE", autoriza_salidas_terreno: false, fecha_autorizacion: "" },
    },
  });
  const errors = form.formState.errors;
  const options = units.data?.data ?? [];
  const selectedUnitId = useWatch({ control: form.control, name: "beneficiario.unidad" });
  const selectedUnit = options.find((unit) => unit.id === selectedUnitId);

  async function submit(values: BeneficiarioAltaFormValues) {
    setGlobalErrors([]);
    try {
      const { relacion, beneficiario, apoderado } = values;
      const { unidad, ...beneficiarioData } = beneficiario;
      const result = await mutation.mutateAsync({
        unidad,
        beneficiario: beneficiarioData,
        apoderado: { ...apoderado },
        parentesco: relacion.parentesco,
        autoriza_salidas_terreno: relacion.autoriza_salidas_terreno,
        ...(relacion.fecha_autorizacion ? { fecha_autorizacion: relacion.fecha_autorizacion } : {}),
      });
      const id = result.data.beneficiario.id;
      toast.success("Beneficiario creado.");
      navigate(`/app/personas/beneficiarios/${id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyAltaServerErrors(apiError.error.details, form.setError);
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (units.isLoading)
    return <FormPage title="Nuevo beneficiario"><p role="status">Cargando unidades autorizadas…</p></FormPage>;
  if (units.isError)
    return <FormPage title="Nuevo beneficiario"><p role="alert">No fue posible cargar tus unidades autorizadas. Intenta nuevamente.</p></FormPage>;
  if (!options.length)
    return <FormPage title="Nuevo beneficiario"><p role="alert">No tienes unidades autorizadas para registrar beneficiarios.</p></FormPage>;

  return (
      <FormPage title="Nuevo beneficiario" returnTo="/app/personas/beneficiarios">
        <p>La rama se determina automáticamente desde la unidad autorizada.</p>
        <p><Link className="secondary-link" to="/app/personas/beneficiarios/nuevo/apoderado-existente">Usar un apoderado existente</Link></p>
      <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
        <FormErrorSummary errors={errorsForSummary(errors, globalErrors)} />
        <fieldset><legend>Datos del beneficiario</legend><div className="form-grid">
          <FormField label="RUT" {...form.register("beneficiario.rut")} error={errors.beneficiario?.rut?.message} />
          <FormField label="Nombres" {...form.register("beneficiario.nombres")} error={errors.beneficiario?.nombres?.message} />
          <FormField label="Apellidos" {...form.register("beneficiario.apellidos")} error={errors.beneficiario?.apellidos?.message} />
          <FormField label="Fecha de nacimiento" type="date" {...form.register("beneficiario.fecha_nacimiento")} error={errors.beneficiario?.fecha_nacimiento?.message} />
          <FormField label="Dirección" required {...form.register("beneficiario.direccion")} error={errors.beneficiario?.direccion?.message} />
          <FormField label="Teléfono" type="tel" required {...form.register("beneficiario.telefono")} error={errors.beneficiario?.telefono?.message} />
          <FormField label="Correo" type="email" {...form.register("beneficiario.email")} error={errors.beneficiario?.email?.message} />
          <FormSelect label="Sexo" options={[{value:"M",label:"Masculino"},{value:"F",label:"Femenino"},{value:"NB",label:"No binario"},{value:"OT",label:"Otro"}]} {...form.register("beneficiario.sexo")} error={errors.beneficiario?.sexo?.message} />
          <FormField label="Fecha de ingreso" type="date" {...form.register("beneficiario.fecha_ingreso")} error={errors.beneficiario?.fecha_ingreso?.message} />
          <FormSelect label="Unidad autorizada" options={options.map((unit) => ({ value: String(unit.id), label: `${unit.nombre} · ${unit.grupo_nombre} · ${unit.rama_nombre}` }))} {...form.register("beneficiario.unidad", { valueAsNumber: true })} error={errors.beneficiario?.unidad?.message} hint={selectedUnit ? `Rama derivada: ${selectedUnit.rama_nombre}.` : "La rama se derivará de esta unidad."} />
        </div></fieldset>
        <fieldset><legend>Nuevo apoderado</legend><div className="form-grid">
          <FormField label="RUT" {...form.register("apoderado.rut")} error={errors.apoderado?.rut?.message} />
          <FormField label="Nombres" {...form.register("apoderado.nombres")} error={errors.apoderado?.nombres?.message} />
          <FormField label="Apellidos" {...form.register("apoderado.apellidos")} error={errors.apoderado?.apellidos?.message} />
          <FormField label="Fecha de nacimiento" type="date" {...form.register("apoderado.fecha_nacimiento")} error={errors.apoderado?.fecha_nacimiento?.message} />
          <FormField label="Dirección" required {...form.register("apoderado.direccion")} error={errors.apoderado?.direccion?.message} />
          <FormField label="Teléfono" type="tel" required {...form.register("apoderado.telefono")} error={errors.apoderado?.telefono?.message} />
          <FormSelect label="Sexo" options={[{value:"M",label:"Masculino"},{value:"F",label:"Femenino"},{value:"NB",label:"No binario"},{value:"OT",label:"Otro"}]} {...form.register("apoderado.sexo")} error={errors.apoderado?.sexo?.message} />
          <FormField label="Correo" type="email" {...form.register("apoderado.email")} error={errors.apoderado?.email?.message} />
        </div></fieldset>
        <fieldset><legend>Relación y autorización</legend><div className="form-grid">
          <FormSelect label="Parentesco" options={[{value:"PADRE",label:"Padre"},{value:"MADRE",label:"Madre"},{value:"TUTOR",label:"Tutor"},{value:"ABUELO",label:"Abuelo/a"},{value:"OTRO",label:"Otro"}]} {...form.register("relacion.parentesco")} error={errors.relacion?.parentesco?.message} />
          <FormField label="Fecha de autorización" type="date" {...form.register("relacion.fecha_autorizacion")} error={errors.relacion?.fecha_autorizacion?.message} />
          <label className="form-checkbox"><input type="checkbox" {...form.register("relacion.autoriza_salidas_terreno")} /> Autoriza salidas a terreno</label>
        </div></fieldset>
        <FormActions isSubmitting={mutation.isPending} submitLabel="Crear beneficiario" />
      </form>
  </FormPage>
  );
}

export function BeneficiarioFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const query = useBeneficiarioDetailQuery(id);
  const mutation = useBeneficiarioMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<BeneficiarioFormValues>({
    resolver: zodResolver(beneficiarioSchema),
    defaultValues: { fecha_ingreso: "" },
  });
  useEffect(() => {
    if (query.data?.data)
      form.reset({ fecha_ingreso: query.data.data.fecha_ingreso ?? "" });
  }, [form, query.data]);
  useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <QueryFormState
        title="Editar beneficiario"
        isLoading={query.isLoading}
        error={query.isError ? query.error : null}
      />
    );
  if (!query.data?.data || !query.data.meta?.permissions?.can_edit)
    return (
      <FormPage title="Editar beneficiario">
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  return (
    <FormPage title="Editar beneficiario">
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            await mutation.mutateAsync(values);
            toast.success("Beneficiario actualizado.");
            navigate("..");
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "fecha_ingreso",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <FormField
          label="Fecha de ingreso"
          type="date"
          {...form.register("fecha_ingreso")}
          error={form.formState.errors.fecha_ingreso?.message}
        />
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Guardar cambios"
        />
      </form>
    </FormPage>
  );
}

export function AsignacionFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const beneficiary = useBeneficiarioDetailQuery(id);
  const mutation = useAsignacionMutation(id);
  const navigate = useNavigate();
  const ramas = useRamasQuery();
  const [page, setPage] = useState(1);
  const form = useForm<AsignacionFormValues>({
    resolver: zodResolver(asignacionSchema),
    defaultValues: { rama_actual: 0, unidad: 0 },
  });
  const ramaId =
    useWatch({ control: form.control, name: "rama_actual" }) || undefined;
  const unidades = useUnidadesSeleccionQuery(ramaId, page);
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const ramaField = form.register("rama_actual", { valueAsNumber: true });
  useUnsavedChanges(form.formState.isDirty);
  if (beneficiary.isLoading || beneficiary.isError)
    return (
      <QueryFormState
        title="Asignar a unidad"
        isLoading={beneficiary.isLoading}
        error={beneficiary.isError ? beneficiary.error : null}
      />
    );
  if (
    !beneficiary.data?.data ||
    !beneficiary.data.meta?.permissions?.can_reassign_unit
  )
    return (
      <FormPage title="Asignar a unidad">
        <p role="alert">El backend no permite reasignar esta ficha.</p>
      </FormPage>
    );
  const unidadOptions = (unidades.data?.data ?? []).map((item) => ({
    value: String(item.id),
    label: item.nombre,
  }));
  return (
    <FormPage title="Asignar a unidad">
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            await mutation.mutateAsync(values);
            toast.success("Asignación actualizada.");
            navigate("..");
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
        <fieldset>
          <legend>Ubicación scout</legend>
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
                ...(ramas.data?.data ?? []).map((item) => ({
                  value: String(item.id),
                  label: item.nombre,
                })),
              ]}
              {...ramaField}
              onChange={(event) => {
                ramaField.onChange(event);
                setPage(1);
                form.setValue("unidad", 0);
              }}
              error={form.formState.errors.rama_actual?.message}
            />
            <FormSelect
              label="Unidad"
              disabled={!ramaId || unidades.isLoading}
              options={[
                {
                  value: "",
                  label: !ramaId
                    ? "Primero selecciona una rama"
                    : unidades.isLoading
                      ? "Buscando unidades…"
                      : unidadOptions.length
                        ? "Selecciona una unidad"
                        : "No hay unidades activas elegibles en esta página",
                },
                ...unidadOptions,
              ]}
              {...form.register("unidad", { valueAsNumber: true })}
              error={form.formState.errors.unidad?.message}
            />
          </div>
          {ramaId && !unidades.isLoading ? (
            <div className="assignment-pagination">
              <span>
                {unidades.data?.meta?.count === 0
                  ? "No hay unidades activas elegibles."
                  : `Mostrando página ${page} de unidades elegibles.`}
              </span>
              <button
                type="button"
                disabled={!unidades.data?.meta?.previous}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={!unidades.data?.meta?.next}
                onClick={() => setPage((value) => value + 1)}
              >
                Más unidades
              </button>
            </div>
          ) : null}
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Guardar asignación"
        />
      </form>
    </FormPage>
  );
}

export function CertificadoFormPage() {
  const id = idFromParam(useParams().adultoId);
  const query = useAdultoDetailQuery(id);
  const mutation = useCertificadoMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<CertificadoFormValues>({
    resolver: zodResolver(certificadoSchema),
    defaultValues: {
      certificado_vigencia_hasta: "",
      certificado_inhabilidades: undefined as never,
    },
  });
  useEffect(() => {
    if (query.data?.data)
      form.reset({
        certificado_vigencia_hasta:
          query.data.data.certificado_vigencia_hasta ?? "",
        certificado_inhabilidades: undefined as never,
      });
  }, [form, query.data]);
  useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <QueryFormState
        title="Renovar certificado de inhabilidades"
        isLoading={query.isLoading}
        error={query.isError ? query.error : null}
      />
    );
  if (!query.data?.data || !query.data.meta?.permissions?.can_renew_certificate)
    return (
      <FormPage title="Renovar certificado de inhabilidades">
        <p role="alert">El backend no permite renovar este certificado.</p>
      </FormPage>
    );
  return (
    <FormPage title="Renovar certificado de inhabilidades">
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            await mutation.mutateAsync(values);
            toast.success("Certificado actualizado.");
            navigate("..");
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "certificado_vigencia_hasta",
                "certificado_inhabilidades",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <fieldset>
          <legend>Documento y vigencia</legend>
          <div className="form-grid">
            <FormField
              label="Vigente hasta"
              type="date"
              {...form.register("certificado_vigencia_hasta")}
              error={form.formState.errors.certificado_vigencia_hasta?.message}
            />
            <FormFileInput
              label="Certificado PDF"
              name="certificado_inhabilidades"
              accept="application/pdf"
              hint="PDF de hasta 5 MB."
              onChange={(event) =>
                form.setValue(
                  "certificado_inhabilidades",
                  event.currentTarget.files?.[0] as never,
                  { shouldDirty: true, shouldValidate: true },
                )
              }
              error={form.formState.errors.certificado_inhabilidades?.message}
            />
          </div>
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Renovar certificado"
        />
      </form>
    </FormPage>
  );
}
