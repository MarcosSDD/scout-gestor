import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch, type UseFormSetError } from "react-hook-form";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { toast } from "react-toastify";
import { FiEdit3, FiGitBranch, FiGrid, FiMapPin, FiUsers } from "react-icons/fi";
import { toApiError } from "../../api/errors";
import { BackLink } from "../../shared/ui/BackLink";
import { DetailFields } from "../../shared/details/DetailFields";
import { SectionHeader } from "../../shared/details/SectionHeader";
import { FormActions } from "../../shared/forms/FormActions";
import { applyDrfErrors } from "../../shared/forms/applyDrfErrors";
import { FormErrorSummary } from "../../shared/forms/FormErrorSummary";
import { FormField } from "../../shared/forms/FormField";
import { DropzoneFileInput } from "../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../shared/forms/FormSelect";
import { AsyncOptionSelect } from "../../shared/forms/AsyncOptionSelect";
import { useUnsavedChanges } from "../../shared/forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../../shared/forms/useDirtyNavigationGuard";
import { useAuth } from "../auth/hooks/useAuth";
import {
  asignacionSchema,
  beneficiarioEdicionSchema,
  beneficiarioEdicionPayloadSchema,
  apoderadoEdicionPayloadSchema,
  apoderadoEdicionSchema,
  certificadoSchema,
  adultoEdicionSchema,
  personaSchema,
  type AsignacionFormValues,
  type BeneficiarioEdicionFormValues,
  type ApoderadoEdicionFormValues,
  beneficiarioAltaSchema,
  beneficiarioAltaUnificadaSchema,
  type BeneficiarioAltaFormValues,
  type BeneficiarioAltaUnificadaFormValues,
  type CertificadoFormValues,
  type AdultoEdicionFormValues,
  type PersonaFormValues,
} from "./personasSchemas";
import {
  useAdultoDetailQuery,
  useBeneficiarioEdicionQuery,
  useApoderadoEdicionQuery,
  useBeneficiarioDetailQuery,
  usePersonaDetailQuery,
} from "./usePersonasQueries";
import {
  useAsignacionMutation,
  useBeneficiarioEdicionMutation,
  useApoderadoEdicionMutation,
  useCertificadoMutation,
  usePersonaMutation,
  useRamasQuery,
  useUnidadesSeleccionPageLoader,
  useBeneficiarioAltaMutation,
  useBeneficiarioExistenteAltaMutation,
  useAdultoMutation,
} from "./usePersonasMutations";
import {
  useBeneficiarioAltaUnidadesQuery,
  useBeneficiarioAltaApoderadosPageLoader,
} from "./usePersonasQueries";
import { AccordionSection } from "./ApoderadoAltaPage";
import styles from "./PersonaForms.module.css";

const idFromParam = (value?: string) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
/** Only same-app destinations are accepted from the query string. */
const safeReturnTo = (value: string | null) =>
  value && value.startsWith("/app/") ? value : null;
const errorsForSummary = (
  errors: Record<string, unknown>,
  global: string[],
) => {
  const result: { name?: string; message?: string }[] = [];
  const visit = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      if (typeof record.message === "string")
        result.push({ name: path, message: record.message });
      else
        Object.entries(record).forEach(([key, child]) =>
          visit(child, path ? `${path}.${key}` : key),
        );
    }
  };
  visit(errors);
  return [...result, ...global.map((message) => ({ message }))];
};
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
      <BackLink to={returnTo} />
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
  const [searchParams] = useSearchParams();
  const personaId = routePersonaId || user?.persona_id || 0;
  const isOwnProfile = !routePersonaId;
  const returnTo =
    safeReturnTo(searchParams.get("returnTo")) ??
    (isOwnProfile ? "/app/perfil" : "..");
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
  const selectedPhoto = useWatch({ control: form.control, name: "foto" });
  const selectedCover = useWatch({ control: form.control, name: "portada" });
  const persona = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const backendDenied = permissions?.can_edit === false;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canPhoto = Boolean(permissions?.can_replace_photo);
  const canPortada = Boolean(permissions?.can_replace_portada);
  useEffect(() => {
    if (!persona) return;
    form.reset({
      rut: persona.rut,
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
      portada: undefined,
      restaurar_foto: false,
      restaurar_portada: false,
    });
  }, [form, persona]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (!personaId)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">Tu cuenta no tiene una persona asociada.</p>
      </FormPage>
    );
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar persona"
          returnTo={returnTo}
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
        />
      </>
    );
  if (backendDenied)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  if (!persona)
    return (
      <FormPage title="Editar persona" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">La ficha no está disponible.</p>
      </FormPage>
    );
  const errors = form.formState.errors;
  async function submit(values: PersonaFormValues) {
    const payload = {
      ...(canIdentity
        ? {
            ...(values.rut ? { rut: values.rut } : {}),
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
      ...(canPortada && values.portada instanceof File ? { portada: values.portada } : {}),
      ...(canPhoto && values.restaurar_foto ? { restaurar_foto: true } : {}),
      ...(canPortada && values.restaurar_portada ? { restaurar_portada: true } : {}),
    };
    try {
      await mutation.mutateAsync(payload);
      toast.success("Persona actualizada.");
      allowDirtyNavigation();
      navigate(returnTo);
    } catch (error) {
      const apiError = toApiError(error);
      setGlobalErrors(
        applyDrfErrors(apiError.error.details, form.setError, [
          "nombres",
          "rut",
          "apellidos",
          "fecha_nacimiento",
          "sexo",
          "direccion",
          "telefono",
          "email",
            "foto",
            "portada",
        ]),
      );
    }
  }
  return (
    <FormPage title="Editar persona" returnTo={returnTo}>
      {unsavedChangesDialog}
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
                label="RUT"
                {...form.register("rut")}
                error={errors.rut?.message}
              />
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
            <DropzoneFileInput
              label="Foto"
              name="foto"
              accept={{
                "image/jpeg": [".jpg", ".jpeg"],
                "image/png": [".png"],
                "image/webp": [".webp"],
              }}
              maxSize={2 * 1024 * 1024}
              file={selectedPhoto instanceof File ? selectedPhoto : undefined}
              kind="image"
              hint="JPG, PNG o WebP; máximo 2 MB."
              onFileChange={(file) => {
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
          {canPortada ? (
            <DropzoneFileInput label="Portada" name="portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024}
              file={selectedCover instanceof File ? selectedCover : undefined}
              hint="JPG, PNG o WebP; máximo 2 MB." error={errors.portada?.message}
              onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })} />
          ) : null}
          {canPhoto ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_foto")} /> Restaurar foto predeterminada</label> : null}
          {canPortada ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_portada")} /> Restaurar portada predeterminada</label> : null}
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
  "beneficiario.rut",
  "beneficiario.nombres",
  "beneficiario.nombre_social",
  "beneficiario.apellidos",
  "beneficiario.fecha_nacimiento",
  "beneficiario.sexo",
  "beneficiario.fecha_ingreso",
  "beneficiario.unidad",
  "beneficiario.direccion",
  "beneficiario.telefono",
  "beneficiario.email",
  "apoderado_existente",
  "apoderado.rut",
  "apoderado.nombres",
  "apoderado.apellidos",
  "apoderado.fecha_nacimiento",
  "apoderado.sexo",
  "apoderado.email",
  "apoderado.telefono",
  "apoderado.direccion",
  "relacion.parentesco",
  "relacion.autoriza_salidas_terreno",
  "relacion.fecha_autorizacion",
  "unidad",
  "parentesco",
  "autoriza_salidas_terreno",
  "fecha_autorizacion",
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
        : path === "apoderado"
          ? "apoderado_existente"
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

export function NuevoBeneficiarioPage({
  defaultGuardianMode = "nuevo",
}: {
  defaultGuardianMode?: "nuevo" | "existente";
}) {
  const navigate = useNavigate();
  const units = useBeneficiarioAltaUnidadesQuery();
  const newGuardianMutation = useBeneficiarioAltaMutation();
  const existingGuardianMutation = useBeneficiarioExistenteAltaMutation();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<BeneficiarioAltaUnificadaFormValues>({
    resolver: zodResolver(beneficiarioAltaUnificadaSchema),
    defaultValues: {
      beneficiario: {
        rut: "",
        nombres: "",
        nombre_social: "",
        apellidos: "",
        fecha_nacimiento: "",
        sexo: "M",
        direccion: "",
        telefono: "",
        fecha_ingreso: "",
        unidad: 0,
      },
      apoderado: {
        rut: "",
        nombres: "",
        apellidos: "",
        fecha_nacimiento: "",
        sexo: "M",
        direccion: "",
        telefono: "",
        email: "",
      },
      modo_apoderado: defaultGuardianMode,
      apoderado_existente: undefined,
      relacion: {
        parentesco: "MADRE",
        autoriza_salidas_terreno: false,
        fecha_autorizacion: "",
      },
    },
  });
  const errors = form.formState.errors;
  const options = units.data?.data ?? [];
  const selectedUnitId = useWatch({
    control: form.control,
    name: "beneficiario.unidad",
  });
  const guardianMode = useWatch({ control: form.control, name: "modo_apoderado" });
  const selectedGuardianId = useWatch({ control: form.control, name: "apoderado_existente" });
  const loadApoderados = useBeneficiarioAltaApoderadosPageLoader(selectedUnitId);
  const selectedUnit = options.find((unit) => unit.id === selectedUnitId);
  const beneficiaryPhoto = useWatch({ control: form.control, name: "beneficiario.foto" });
  const beneficiaryCover = useWatch({ control: form.control, name: "beneficiario.portada" });
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  async function submit(values: BeneficiarioAltaUnificadaFormValues) {
    setGlobalErrors([]);
    try {
      const { relacion, beneficiario } = values;
      const { unidad, nombre_social, ...beneficiarioData } = beneficiario;
      const relationData = {
        parentesco: relacion.parentesco,
        autoriza_salidas_terreno: relacion.autoriza_salidas_terreno,
        ...(relacion.fecha_autorizacion
          ? { fecha_autorizacion: relacion.fecha_autorizacion }
          : {}),
      };
      const beneficiaryData = {
        ...beneficiarioData,
        ...(nombre_social ? { nombre_social } : {}),
      };
      const result = values.modo_apoderado === "existente"
        ? await existingGuardianMutation.mutateAsync({
            unidad,
            beneficiario: beneficiaryData,
            apoderado: values.apoderado_existente!,
            ...relationData,
          })
        : await newGuardianMutation.mutateAsync({
            unidad,
            beneficiario: beneficiaryData,
            apoderado: beneficiarioAltaSchema.shape.apoderado.parse(values.apoderado),
            ...relationData,
          });
      const id = result.data.beneficiario.id;
      toast.success("Beneficiario creado.");
      allowDirtyNavigation();
      navigate(`/app/personas/beneficiarios/${id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyAltaServerErrors(
        apiError.error.details,
        form.setError,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (units.isLoading)
    return (
      <FormPage title="Nuevo beneficiario">
        {unsavedChangesDialog}
        <p role="status">Cargando unidades autorizadas…</p>
      </FormPage>
    );
  if (units.isError)
    return (
      <FormPage title="Nuevo beneficiario">
        {unsavedChangesDialog}
        <p role="alert">
          No fue posible cargar tus unidades autorizadas. Intenta nuevamente.
        </p>
      </FormPage>
    );
  if (!options.length)
    return (
      <FormPage title="Nuevo beneficiario">
        {unsavedChangesDialog}
        <p role="alert">
          No tienes unidades autorizadas para registrar beneficiarios.
        </p>
      </FormPage>
    );

  return (
    <FormPage title="Nuevo beneficiario" returnTo="/app/personas/beneficiarios">
      {unsavedChangesDialog}
      <p>La rama se determina automáticamente desde la unidad autorizada.</p>
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormErrorSummary errors={errorsForSummary(errors, globalErrors)} />
        <fieldset>
          <legend>Datos del beneficiario</legend>
          <div className="form-grid">
            <FormField
              label="RUT"
              {...form.register("beneficiario.rut")}
              error={errors.beneficiario?.rut?.message}
            />
            <FormField
              label="Nombres"
              {...form.register("beneficiario.nombres")}
              error={errors.beneficiario?.nombres?.message}
            />
            <FormField
              label="Nombre social (opcional)"
              {...form.register("beneficiario.nombre_social")}
              error={errors.beneficiario?.nombre_social?.message}
            />
            <FormField
              label="Apellidos"
              {...form.register("beneficiario.apellidos")}
              error={errors.beneficiario?.apellidos?.message}
            />
            <FormField
              label="Fecha de nacimiento"
              type="date"
              {...form.register("beneficiario.fecha_nacimiento")}
              error={errors.beneficiario?.fecha_nacimiento?.message}
            />
            <FormField
              label="Dirección"
              required
              {...form.register("beneficiario.direccion")}
              error={errors.beneficiario?.direccion?.message}
            />
            <FormField
              label="Teléfono"
              type="tel"
              required
              {...form.register("beneficiario.telefono")}
              error={errors.beneficiario?.telefono?.message}
            />
            <FormField
              label="Correo"
              type="email"
              {...form.register("beneficiario.email")}
              error={errors.beneficiario?.email?.message}
            />
            <FormSelect
              label="Sexo"
              options={[
                { value: "M", label: "Masculino" },
                { value: "F", label: "Femenino" },
                { value: "NB", label: "No binario" },
                { value: "OT", label: "Otro" },
              ]}
              {...form.register("beneficiario.sexo")}
              error={errors.beneficiario?.sexo?.message}
            />
            <FormField
              label="Fecha de ingreso"
              type="date"
              {...form.register("beneficiario.fecha_ingreso")}
              error={errors.beneficiario?.fecha_ingreso?.message}
            />
            <FormSelect
              label="Unidad autorizada"
              options={options.map((unit) => ({
                value: String(unit.id),
                label: `${unit.nombre} · ${unit.grupo_nombre} · ${unit.rama_nombre}`,
              }))}
              {...form.register("beneficiario.unidad", { valueAsNumber: true })}
              onChange={(event) => {
                form.setValue("beneficiario.unidad", Number(event.target.value), {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                form.setValue("apoderado_existente", undefined, { shouldValidate: true });
              }}
              error={errors.beneficiario?.unidad?.message}
              hint={
                selectedUnit
                  ? `Rama derivada: ${selectedUnit.rama_nombre}.`
                  : "La rama se derivará de esta unidad."
              }
            />
          </div>
        </fieldset>
        <fieldset>
          <legend>Imágenes del perfil (opcionales)</legend>
          <p>Si no subes imágenes se usarán las predeterminadas.</p>
          <div className="form-columns">
            <DropzoneFileInput label="Foto de perfil" name="beneficiario.foto" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={beneficiaryPhoto}
              hint="JPG, PNG o WebP; máximo 2 MB." error={errors.beneficiario?.foto?.message}
              onFileChange={(file) => form.setValue("beneficiario.foto", file, { shouldDirty: true, shouldValidate: true })} />
            <DropzoneFileInput label="Portada" name="beneficiario.portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={beneficiaryCover}
              hint="JPG, PNG o WebP; máximo 2 MB." error={errors.beneficiario?.portada?.message}
              onFileChange={(file) => form.setValue("beneficiario.portada", file, { shouldDirty: true, shouldValidate: true })} />
          </div>
        </fieldset>
        <AccordionSection
          title="Usar un apoderado existente"
          icon={<FiUsers />}
          isOpen={guardianMode === "existente"}
          onToggle={() =>
            form.setValue(
              "modo_apoderado",
              guardianMode === "existente" ? "nuevo" : "existente",
              { shouldDirty: true, shouldValidate: true },
            )
          }
        >
          <fieldset>
            <legend>Apoderado existente</legend>
            <AsyncOptionSelect
              name="apoderado_existente"
              label="Buscar por nombre"
              value={selectedGuardianId || null}
              onChange={(id) => {
                form.setValue("apoderado_existente", id, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                form.clearErrors("apoderado_existente");
              }}
              loadPage={loadApoderados}
              cacheKey={selectedUnitId}
              disabled={!selectedUnitId}
              error={errors.apoderado_existente?.message}
              placeholder="Escribe un nombre o apellido…"
              hint={
                selectedUnitId
                  ? "Se muestran todos los apoderados activos, sin importar la unidad de sus beneficiarios actuales."
                  : "Selecciona una unidad para buscar apoderados."
              }
            />
          </fieldset>
        </AccordionSection>
        {guardianMode === "nuevo" ? <fieldset>
          <legend>Nuevo apoderado</legend>
          <div className="form-grid">
            <FormField
              label="RUT"
              {...form.register("apoderado.rut")}
              error={errors.apoderado?.rut?.message}
            />
            <FormField
              label="Nombres"
              {...form.register("apoderado.nombres")}
              error={errors.apoderado?.nombres?.message}
            />
            <FormField
              label="Apellidos"
              {...form.register("apoderado.apellidos")}
              error={errors.apoderado?.apellidos?.message}
            />
            <FormField
              label="Fecha de nacimiento"
              type="date"
              {...form.register("apoderado.fecha_nacimiento")}
              error={errors.apoderado?.fecha_nacimiento?.message}
            />
            <FormField
              label="Dirección"
              required
              {...form.register("apoderado.direccion")}
              error={errors.apoderado?.direccion?.message}
            />
            <FormField
              label="Teléfono"
              type="tel"
              required
              {...form.register("apoderado.telefono")}
              error={errors.apoderado?.telefono?.message}
            />
            <FormSelect
              label="Sexo"
              options={[
                { value: "M", label: "Masculino" },
                { value: "F", label: "Femenino" },
                { value: "NB", label: "No binario" },
                { value: "OT", label: "Otro" },
              ]}
              {...form.register("apoderado.sexo")}
              error={errors.apoderado?.sexo?.message}
            />
            <FormField
              label="Correo"
              type="email"
              {...form.register("apoderado.email")}
              error={errors.apoderado?.email?.message}
            />
          </div>
        </fieldset> : null}
        <fieldset>
          <legend>Relación y autorización</legend>
          <div className="form-grid">
            <FormSelect
              label="Parentesco"
              options={[
                { value: "PADRE", label: "Padre" },
                { value: "MADRE", label: "Madre" },
                { value: "TUTOR", label: "Tutor" },
                { value: "ABUELO", label: "Abuelo/a" },
                { value: "OTRO", label: "Otro" },
              ]}
              {...form.register("relacion.parentesco")}
              error={errors.relacion?.parentesco?.message}
            />
            <FormField
              label="Fecha de autorización"
              type="date"
              {...form.register("relacion.fecha_autorizacion")}
              error={errors.relacion?.fecha_autorizacion?.message}
            />
            <label className="form-checkbox">
              <input
                type="checkbox"
                {...form.register("relacion.autoriza_salidas_terreno")}
              />{" "}
              Autoriza salidas a terreno
            </label>
          </div>
        </fieldset>
        <FormActions
          isSubmitting={newGuardianMutation.isPending || existingGuardianMutation.isPending}
          submitLabel="Crear beneficiario"
        />
      </form>
    </FormPage>
  );
}

export function BeneficiarioFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const query = useBeneficiarioEdicionQuery(id);
  const mutation = useBeneficiarioEdicionMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<BeneficiarioEdicionFormValues>({
    resolver: zodResolver(beneficiarioEdicionSchema),
    defaultValues: { persona: {}, beneficiario: {}, foto: undefined, portada: undefined, restaurar_foto: false, restaurar_portada: false },
  });
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canProfileData = Boolean(permissions?.can_edit_profile_data);
  const canPhoto = Boolean(permissions?.can_replace_photo);
  const canPortada = Boolean(permissions?.can_replace_portada);
  const photoFile = useWatch({ control: form.control, name: "foto" });
  const coverFile = useWatch({ control: form.control, name: "portada" });
  const canReassignUnit = Boolean(permissions?.can_reassign_unit);
  useEffect(() => {
    if (!data || form.formState.isDirty) return;
    form.reset({
      persona: {
        ...(canIdentity
          ? {
              nombres: data.persona?.nombres ?? "",
              nombre_social: data.persona?.nombre_social ?? "",
              apellidos: data.persona?.apellidos ?? "",
              fecha_nacimiento: data.persona?.fecha_nacimiento ?? "",
              sexo: ["M", "F", "NB", "OT"].includes(data.persona?.sexo ?? "")
                ? (data.persona?.sexo as "M" | "F" | "NB" | "OT")
                : "",
            }
          : {}),
        ...(canContact
          ? {
              direccion: data.persona?.direccion ?? "",
              telefono: data.persona?.telefono ?? "",
              email: data.persona?.email ?? "",
            }
          : {}),
      },
      beneficiario: canProfileData
        ? { fecha_ingreso: data.beneficiario?.fecha_ingreso ?? "" }
        : {},
      foto: undefined,
      portada: undefined,
      restaurar_foto: false,
      restaurar_portada: false,
    });
  }, [canContact, canIdentity, canProfileData, data, form]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar beneficiario"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
        />
      </>
    );
  if (!data)
    return (
      <FormPage title="Editar beneficiario">
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  const dirty = form.formState.dirtyFields;
  const errors = form.formState.errors;
  const hasEditableSection = canIdentity || canContact || canProfileData || canPhoto || canPortada;
  async function submit(values: BeneficiarioEdicionFormValues) {
    setGlobalErrors([]);
    const persona = {
      ...(canIdentity && dirty.persona?.nombres
        ? { nombres: values.persona.nombres }
        : {}),
      ...(canIdentity && dirty.persona?.nombre_social
        ? { nombre_social: values.persona.nombre_social }
        : {}),
      ...(canIdentity && dirty.persona?.apellidos
        ? { apellidos: values.persona.apellidos }
        : {}),
      ...(canIdentity && dirty.persona?.fecha_nacimiento
        ? { fecha_nacimiento: values.persona.fecha_nacimiento }
        : {}),
      ...(canIdentity && dirty.persona?.sexo
        ? { sexo: values.persona.sexo }
        : {}),
      ...(canContact && dirty.persona?.direccion
        ? { direccion: values.persona.direccion }
        : {}),
      ...(canContact && dirty.persona?.telefono
        ? { telefono: values.persona.telefono }
        : {}),
      ...(canContact && dirty.persona?.email
        ? { email: values.persona.email }
        : {}),
    };
    const payload = beneficiarioEdicionPayloadSchema.parse({
      ...(Object.keys(persona).length ? { persona } : {}),
      ...(canProfileData && dirty.beneficiario?.fecha_ingreso
        ? { beneficiario: { fecha_ingreso: values.beneficiario.fecha_ingreso } }
        : {}),
      ...(canPhoto && values.foto instanceof File ? { foto: values.foto } : {}),
      ...(canPortada && values.portada instanceof File ? { portada: values.portada } : {}),
      ...(canPhoto && values.restaurar_foto ? { restaurar_foto: true } : {}),
      ...(canPortada && values.restaurar_portada ? { restaurar_portada: true } : {}),
    });
    if (!Object.keys(payload).length) return;
    try {
      await mutation.mutateAsync(payload);
      toast.success("Beneficiario actualizado.");
      allowDirtyNavigation();
      navigate("..");
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyBeneficiarioEdicionServerErrors(
        apiError.error.details,
        form.setError,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }
  return (
    <FormPage title="Editar beneficiario">
      {unsavedChangesDialog}
      <section
        className={styles.assignment}
        aria-labelledby="beneficiary-assignment-title"
      >
        <SectionHeader
          id="beneficiary-assignment-title"
          title="Asignación actual"
          icon={<FiMapPin />}
        />
        <DetailFields
          items={[
            {
              label: "Rama",
              value: data.contexto?.rama.nombre ?? "Sin rama asignada",
              icon: <FiGitBranch />,
            },
            {
              label: "Unidad",
              value: data.contexto?.unidad.nombre ?? "Sin unidad asignada",
              icon: <FiGrid />,
            },
          ]}
        />
        {canReassignUnit ? (
          <p className={styles.assignmentLink}>
            <Link
              className="secondary-link"
              to={`/app/personas/beneficiarios/${id}/asignacion`}
            >
              Cambiar asignación de unidad
            </Link>
          </p>
        ) : null}
      </section>
      {hasEditableSection ? (
        <form
          className="domain-form"
          noValidate
          onSubmit={form.handleSubmit(submit)}
        >
          <FormErrorSummary
            errors={[
              ...nestedErrorsForSummary(errors),
              ...globalErrors.map((message) => ({ message })),
            ]}
          />
          {canIdentity ? (
            <fieldset>
              <legend>Identidad</legend>
              <div className="form-grid">
                <FormField
                  label="Nombres"
                  {...form.register("persona.nombres")}
                  error={errors.persona?.nombres?.message}
                />
                <FormField
                  label="Nombre social (opcional)"
                  {...form.register("persona.nombre_social")}
                  error={errors.persona?.nombre_social?.message}
                />
                <FormField
                  label="Apellidos"
                  {...form.register("persona.apellidos")}
                  error={errors.persona?.apellidos?.message}
                />
                <FormField
                  label="Fecha de nacimiento"
                  type="date"
                  {...form.register("persona.fecha_nacimiento")}
                  error={errors.persona?.fecha_nacimiento?.message}
                />
                <FormSelect
                  label="Sexo"
                  options={[
                    { value: "M", label: "Masculino" },
                    { value: "F", label: "Femenino" },
                    { value: "NB", label: "No binario" },
                    { value: "OT", label: "Otro" },
                  ]}
                  {...form.register("persona.sexo")}
                  error={errors.persona?.sexo?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {canContact ? (
            <fieldset>
              <legend>Contacto</legend>
              <div className="form-grid">
                <FormField
                  label="Correo"
                  type="email"
                  {...form.register("persona.email")}
                  error={errors.persona?.email?.message}
                />
                <FormField
                  label="Teléfono"
                  type="tel"
                  {...form.register("persona.telefono")}
                  error={errors.persona?.telefono?.message}
                />
                <FormField
                  label="Dirección"
                  {...form.register("persona.direccion")}
                  error={errors.persona?.direccion?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {canProfileData ? (
            <fieldset>
              <legend>Datos de beneficiario</legend>
              <div className="form-grid">
                <FormField
                  label="Fecha de ingreso"
                  type="date"
                  {...form.register("beneficiario.fecha_ingreso")}
                  error={errors.beneficiario?.fecha_ingreso?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {canPhoto || canPortada ? (
            <fieldset>
              <legend>Imágenes del perfil</legend>
              <p>Si restauras una imagen se volverá a usar la predeterminada.</p>
              <div className="form-columns">
                {canPhoto ? <DropzoneFileInput label="Foto de perfil" name="foto" kind="image"
                  accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
                  maxSize={2 * 1024 * 1024} file={photoFile}
                  hint="JPG, PNG o WebP; máximo 2 MB." error={errors.foto?.message}
                  onFileChange={(file) => form.setValue("foto", file, { shouldDirty: true, shouldValidate: true })} /> : null}
                {canPortada ? <DropzoneFileInput label="Portada" name="portada" kind="image"
                  accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
                  maxSize={2 * 1024 * 1024} file={coverFile}
                  hint="JPG, PNG o WebP; máximo 2 MB." error={errors.portada?.message}
                  onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })} /> : null}
              </div>
              {canPhoto ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_foto")} /> Restaurar foto predeterminada</label> : null}
              {canPortada ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_portada")} /> Restaurar portada predeterminada</label> : null}
            </fieldset>
          ) : null}
          <FormActions
            isSubmitting={mutation.isPending}
            submitLabel="Guardar cambios"
          >
            {/* <Link className="secondary-link" to="..">Cancelar</Link> */}
          </FormActions>
        </form>
      ) : (
        <p role="alert">
          El backend no permite editar los datos de esta ficha.
        </p>
      )}
    </FormPage>
  );
}

const apoderadoEdicionFieldPaths = [
  "persona.nombres",
  "persona.apellidos",
  "persona.fecha_nacimiento",
  "persona.sexo",
  "persona.direccion",
  "persona.telefono",
  "persona.email",
] as const;

// Relation errors include their array position, so the summary and focus target
// the same RHF field that was submitted.
// eslint-disable-next-line react-refresh/only-export-components
export function applyApoderadoEdicionServerErrors(
  details: unknown,
  setError: UseFormSetError<ApoderadoEdicionFormValues>,
) {
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (
      value &&
      typeof value === "object" &&
      (!Array.isArray(value) ||
        value.some((item) => item && typeof item === "object"))
    ) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.map(String).join(" ")
      : String(value ?? "");
    const isPersonaField = apoderadoEdicionFieldPaths.includes(path as never);
    const isRelationField =
      /^relaciones\.\d+\.(parentesco|autoriza_salidas_terreno|fecha_autorizacion)$/.test(
        path,
      );
    if (isPersonaField || isRelationField)
      setError(path as never, { type: "server", message });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}

export function ApoderadoFormPage() {
  const id = idFromParam(useParams().apoderadoId);
  const query = useApoderadoEdicionQuery(id);
  const mutation = useApoderadoEdicionMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<ApoderadoEdicionFormValues>({
    resolver: zodResolver(apoderadoEdicionSchema),
    defaultValues: { persona: {}, relaciones: [] },
  });
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canEditRelations = Boolean(permissions?.can_edit_relationships);
  useEffect(() => {
    if (!data || form.formState.isDirty) return;
    form.reset({
      persona: {
        ...(canIdentity
          ? {
              nombres: data.persona.nombres ?? "",
              apellidos: data.persona.apellidos ?? "",
              fecha_nacimiento: data.persona.fecha_nacimiento ?? "",
              sexo: ["M", "F", "NB", "OT"].includes(data.persona.sexo ?? "")
                ? (data.persona.sexo as "M" | "F" | "NB" | "OT")
                : "",
            }
          : {}),
        ...(canContact
          ? {
              direccion: data.persona.direccion ?? "",
              telefono: data.persona.telefono ?? "",
              email: data.persona.email ?? "",
            }
          : {}),
      },
      relaciones: data.relaciones.map((relation) => ({
        id: relation.id,
        parentesco: relation.parentesco,
        autoriza_salidas_terreno: relation.autoriza_salidas_terreno,
        fecha_autorizacion: relation.fecha_autorizacion ?? "",
      })),
    });
  }, [canContact, canEditRelations, canIdentity, data, form]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar apoderado"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
          returnTo={`/app/personas/apoderados/${id}`}
        />
      </>
    );
  if (!data)
    return (
      <FormPage
        title="Editar apoderado"
        returnTo={`/app/personas/apoderados/${id}`}
      >
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  const dirty = form.formState.dirtyFields;
  const errors = form.formState.errors;
  const hasEditableSection = canIdentity || canContact || canEditRelations;
  async function submit(values: ApoderadoEdicionFormValues) {
    setGlobalErrors([]);
    const persona = {
      ...(canIdentity && dirty.persona?.nombres
        ? { nombres: values.persona.nombres }
        : {}),
      ...(canIdentity && dirty.persona?.apellidos
        ? { apellidos: values.persona.apellidos }
        : {}),
      ...(canIdentity && dirty.persona?.fecha_nacimiento
        ? { fecha_nacimiento: values.persona.fecha_nacimiento }
        : {}),
      ...(canIdentity && dirty.persona?.sexo
        ? { sexo: values.persona.sexo }
        : {}),
      ...(canContact && dirty.persona?.direccion
        ? { direccion: values.persona.direccion }
        : {}),
      ...(canContact && dirty.persona?.telefono
        ? { telefono: values.persona.telefono }
        : {}),
      ...(canContact && dirty.persona?.email
        ? { email: values.persona.email }
        : {}),
    };
    const relaciones = canEditRelations
      ? values.relaciones.flatMap((relation, index) => {
          const relationDirty = dirty.relaciones?.[index];
          if (!relationDirty) return [];
          const update = {
            id: relation.id,
            ...(relationDirty.parentesco
              ? { parentesco: relation.parentesco }
              : {}),
            ...(relationDirty.autoriza_salidas_terreno
              ? { autoriza_salidas_terreno: relation.autoriza_salidas_terreno }
              : {}),
            ...(relationDirty.fecha_autorizacion
              ? { fecha_autorizacion: relation.fecha_autorizacion }
              : {}),
          };
          return Object.keys(update).length > 1 ? [update] : [];
        })
      : [];
    const payload = apoderadoEdicionPayloadSchema.parse({
      ...(Object.keys(persona).length ? { persona } : {}),
      ...(relaciones.length ? { relaciones } : {}),
    });
    if (!Object.keys(payload).length) return;
    try {
      await mutation.mutateAsync(payload);
      toast.success("Apoderado actualizado.");
      allowDirtyNavigation();
      navigate("..");
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyApoderadoEdicionServerErrors(
        apiError.error.details,
        form.setError,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }
  return (
    <FormPage
      title="Editar apoderado"
      returnTo={`/app/personas/apoderados/${id}`}
    >
      {unsavedChangesDialog}
      {hasEditableSection ? (
        <form
          className="domain-form"
          noValidate
          onSubmit={form.handleSubmit(submit)}
        >
          <FormErrorSummary
            errors={[
              ...nestedErrorsForSummary(errors),
              ...globalErrors.map((message) => ({ message })),
            ]}
          />
          {canIdentity ? (
            <fieldset>
              <legend>Identidad</legend>
              <div className="form-grid">
                <FormField
                  label="Nombres"
                  {...form.register("persona.nombres")}
                  error={errors.persona?.nombres?.message}
                />
                <FormField
                  label="Apellidos"
                  {...form.register("persona.apellidos")}
                  error={errors.persona?.apellidos?.message}
                />
                <FormField
                  label="Fecha de nacimiento"
                  type="date"
                  {...form.register("persona.fecha_nacimiento")}
                  error={errors.persona?.fecha_nacimiento?.message}
                />
                <FormSelect
                  label="Sexo"
                  options={[
                    { value: "M", label: "Masculino" },
                    { value: "F", label: "Femenino" },
                    { value: "NB", label: "No binario" },
                    { value: "OT", label: "Otro" },
                  ]}
                  {...form.register("persona.sexo")}
                  error={errors.persona?.sexo?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {canContact ? (
            <fieldset>
              <legend>Contacto</legend>
              <div className="form-grid">
                <FormField
                  label="Correo"
                  type="email"
                  {...form.register("persona.email")}
                  error={errors.persona?.email?.message}
                />
                <FormField
                  label="Teléfono"
                  type="tel"
                  {...form.register("persona.telefono")}
                  error={errors.persona?.telefono?.message}
                />
                <FormField
                  label="Dirección"
                  {...form.register("persona.direccion")}
                  error={errors.persona?.direccion?.message}
                />
              </div>
            </fieldset>
          ) : null}
          {data.relaciones.length ? (
            <fieldset>
              <legend>Relaciones y autorizaciones</legend>
              {data.relaciones.map((relation, index) => (
                <section
                  key={relation.id}
                  className="form-grid"
                  aria-labelledby={`relacion-${relation.id}`}
                >
                  <div>
                    <h2 id={`relacion-${relation.id}`}>
                      {relation.beneficiario.nombres}{" "}
                      {relation.beneficiario.apellidos}
                    </h2>
                    <p>
                      {[
                        relation.beneficiario.rama_nombre,
                        relation.beneficiario.unidad_nombre,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Beneficiario asociado"}
                    </p>
                  </div>
                  {canEditRelations ? (
                    <>
                      <FormSelect
                        label="Parentesco"
                        options={[
                          { value: "PADRE", label: "Padre" },
                          { value: "MADRE", label: "Madre" },
                          { value: "TUTOR", label: "Tutor" },
                          { value: "ABUELO", label: "Abuelo/a" },
                          { value: "OTRO", label: "Otro" },
                        ]}
                        {...form.register(`relaciones.${index}.parentesco`)}
                        error={errors.relaciones?.[index]?.parentesco?.message}
                      />
                      <FormField
                        label="Fecha de autorización"
                        type="date"
                        {...form.register(
                          `relaciones.${index}.fecha_autorizacion`,
                        )}
                        error={
                          errors.relaciones?.[index]?.fecha_autorizacion
                            ?.message
                        }
                      />
                      <label className="form-checkbox">
                        <input
                          type="checkbox"
                          {...form.register(
                            `relaciones.${index}.autoriza_salidas_terreno`,
                          )}
                        />{" "}
                        Autoriza salidas a terreno
                      </label>
                    </>
                  ) : (
                    <p>
                      Parentesco: {relation.parentesco}.{" "}
                      {relation.autoriza_salidas_terreno
                        ? `Autoriza salidas${relation.fecha_autorizacion ? ` desde ${relation.fecha_autorizacion}` : ""}.`
                        : "No autoriza salidas a terreno."}
                    </p>
                  )}
                </section>
              ))}
            </fieldset>
          ) : null}
          <FormActions
            isSubmitting={mutation.isPending}
            submitLabel="Guardar cambios"
          >
            <Link className="secondary-link" to="..">
              Cancelar
            </Link>
          </FormActions>
        </form>
      ) : (
        <p role="alert">
          El backend no permite editar los datos de esta ficha.
        </p>
      )}
    </FormPage>
  );
}

const beneficiarioEdicionFieldPaths = [
  "persona.nombres",
  "persona.apellidos",
  "persona.fecha_nacimiento",
  "persona.sexo",
  "persona.direccion",
  "persona.telefono",
  "persona.email",
  "beneficiario.fecha_ingreso",
] as const;

// Kept with the composed form so API and RHF nested paths cannot drift.
// eslint-disable-next-line react-refresh/only-export-components
export function applyBeneficiarioEdicionServerErrors(
  details: unknown,
  setError: UseFormSetError<BeneficiarioEdicionFormValues>,
) {
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.map(String).join(" ")
      : String(value ?? "");
    if (beneficiarioEdicionFieldPaths.includes(path as never))
      setError(path as never, { type: "server", message });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}

function nestedErrorsForSummary(
  errors: unknown,
  prefix = "",
): Array<{ name: string; message?: string }> {
  if (!errors || typeof errors !== "object")
    return [] as Array<{ name: string; message?: string }>;
  const value = errors as Record<string, unknown>;
  if (typeof value.message === "string")
    return [{ name: prefix, message: value.message }];
  return Object.entries(value).flatMap(([key, child]) =>
    nestedErrorsForSummary(child, prefix ? `${prefix}.${key}` : key),
  );
}

export function AsignacionFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const beneficiary = useBeneficiarioDetailQuery(id);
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

  return (
    <AsignacionForm beneficiarioId={id} beneficiary={beneficiary.data.data} />
  );
}

function AsignacionForm({
  beneficiarioId,
  beneficiary,
}: {
  beneficiarioId: number;
  beneficiary: NonNullable<
    ReturnType<typeof useBeneficiarioDetailQuery>["data"]
  >["data"];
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
    <FormPage title="Asignar a unidad">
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
              navigate("..");
              return;
            }
            await mutation.mutateAsync(values);
            toast.success("Asignación actualizada.");
            allowDirtyNavigation();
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

const rolPrincipalLabels: Record<string, string> = {
  DIRIGENTE: "Dirigente",
  GUIADORA: "Guiadora",
  RESP_GRUPO: "Responsable de grupo",
  APODERADO: "Apoderado",
  COLABORADOR: "Colaborador",
};

export function AdultoFormPage() {
  const id = idFromParam(useParams().adultoId);
  const returnTo = `/app/personas/adultos/${id}`;
  const query = useAdultoDetailQuery(id);
  const mutation = useAdultoMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<AdultoEdicionFormValues>({
    resolver: zodResolver(adultoEdicionSchema),
    defaultValues: { rol_principal: "DIRIGENTE" },
  });
  const editableRoles = query.data?.meta?.roles_editables ?? [];
  useEffect(() => {
    const role = query.data?.data?.rol_principal;
    const allowed = query.data?.meta?.roles_editables ?? [];
    if (!allowed.length) return;
    // Keep the current profile when it is still assignable; otherwise fall
    // back to the first role the backend authorizes.
    form.reset({
      rol_principal: (role && allowed.includes(role)
        ? role
        : allowed[0]) as AdultoEdicionFormValues["rol_principal"],
    });
  }, [form, query.data]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar adulto"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
    returnTo={returnTo}
        />
      </>
    );
  if (
    !query.data?.data ||
    query.data.meta?.permissions?.can_edit !== true ||
    !editableRoles.length
  )
    return (
      <FormPage title="Editar adulto" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  return (
    <FormPage title="Editar adulto" returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          setGlobalErrors([]);
          try {
            await mutation.mutateAsync(values);
            toast.success("Adulto actualizado.");
            allowDirtyNavigation();
            navigate(returnTo);
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "rol_principal",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <fieldset>
          <legend>Perfil adulto</legend>
          <div className="form-grid">
            <FormSelect
              label="Rol principal"
              options={editableRoles.map((role) => ({
                value: role,
                label: rolPrincipalLabels[role] ?? role,
              }))}
              {...form.register("rol_principal")}
              error={form.formState.errors.rol_principal?.message}
              hint="Solo se ofrecen los perfiles autorizados para tu alcance."
            />
          </div>
        </fieldset>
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
  const certificateFile = useWatch({
    control: form.control,
    name: "certificado_inhabilidades",
  });
  useEffect(() => {
    if (query.data?.data)
      form.reset({
        certificado_vigencia_hasta:
          query.data.data.certificado_vigencia_hasta ?? "",
        certificado_inhabilidades: undefined as never,
      });
  }, [form, query.data]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Renovar certificado de inhabilidades"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
        />
      </>
    );
  if (!query.data?.data || !query.data.meta?.permissions?.can_renew_certificate)
    return (
      <FormPage title="Renovar certificado de inhabilidades">
        {unsavedChangesDialog}
        <p role="alert">El backend no permite renovar este certificado.</p>
      </FormPage>
    );
  return (
    <FormPage title="Renovar certificado de inhabilidades">
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            await mutation.mutateAsync(values);
            toast.success("Certificado actualizado.");
            allowDirtyNavigation();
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
            <DropzoneFileInput
              label="Certificado PDF"
              name="certificado_inhabilidades"
              accept={{ "application/pdf": [".pdf"] }}
              maxSize={5 * 1024 * 1024}
              file={certificateFile}
              hint="PDF de hasta 5 MB."
              onFileChange={(file) =>
                form.setValue(
                  "certificado_inhabilidades",
                  file as never,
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
