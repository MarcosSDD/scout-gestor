import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { BackLink } from "../../../../shared/ui/BackLink";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { AsyncOptionSelect } from "../../../../shared/forms/AsyncOptionSelect";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import {
  useBeneficiarioAltaUnidadesQuery,
  useBeneficiarioAltaApoderadosPageLoader,
} from "../hooks/useBeneficiariosQueries";
import { useBeneficiarioExistenteAltaMutation } from "../hooks/useBeneficiariosMutations";
import {
  beneficiarioExistenteAltaSchema,
  type BeneficiarioExistenteAltaFormValues,
} from "../schemas/beneficiariosSchemas";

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
      if (typeof record.message === "string")
        result.push({ name: path, message: record.message });
      else
        Object.entries(record).forEach(([key, child]) =>
          walk(child, path ? `${path}.${key}` : key),
        );
    }
  };
  walk(errors);
  return [...result, ...global.map((message) => ({ message }))];
}

function applyServerErrors(
  details: unknown,
  setError: (name: never, error: { type: string; message: string }) => void,
) {
  const allowed = new Set([
    "beneficiario.rut",
    "beneficiario.nombres",
    "beneficiario.nombre_social",
    "beneficiario.apellidos",
    "beneficiario.fecha_nacimiento",
    "beneficiario.sexo",
    "beneficiario.fecha_ingreso",
    "beneficiario.direccion",
    "beneficiario.telefono",
    "beneficiario.email",
    "beneficiario.unidad",
    "apoderado",
    "relacion.parentesco",
    "relacion.autoriza_salidas_terreno",
    "relacion.fecha_autorizacion",
    "unidad",
    "parentesco",
    "autoriza_salidas_terreno",
    "fecha_autorizacion",
  ]);
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.join(" ")
      : String(value ?? "");
    const field =
      path === "unidad"
        ? "beneficiario.unidad"
        : path === "parentesco"
          ? "relacion.parentesco"
          : path;
    if (allowed.has(path) || allowed.has(field))
      setError(field as never, { type: "server", message });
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
  const form = useForm<BeneficiarioExistenteAltaFormValues>({
    resolver: zodResolver(beneficiarioExistenteAltaSchema),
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
        email: "",
        fecha_ingreso: "",
        unidad: 0,
      },
      apoderado: 0,
      relacion: {
        parentesco: "MADRE",
        autoriza_salidas_terreno: false,
        fecha_autorizacion: "",
      },
    },
  });
  const selectedUnitId = useWatch({
    control: form.control,
    name: "beneficiario.unidad",
  });
  const selectedGuardianId = useWatch({
    control: form.control,
    name: "apoderado",
  });
  const photoFile = useWatch({ control: form.control, name: "beneficiario.foto" });
  const coverFile = useWatch({ control: form.control, name: "beneficiario.portada" });
  const loadApoderados = useBeneficiarioAltaApoderadosPageLoader(selectedUnitId);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  async function submit(values: BeneficiarioExistenteAltaFormValues) {
    setGlobalErrors([]);
    try {
      const { relacion, beneficiario, apoderado } = values;
      const { unidad, nombre_social, ...beneficiarioData } = beneficiario;
      const result = await mutation.mutateAsync({
        unidad,
        beneficiario: { ...beneficiarioData, ...(nombre_social ? { nombre_social } : {}) },
        apoderado,
        parentesco: relacion.parentesco,
        autoriza_salidas_terreno: relacion.autoriza_salidas_terreno,
        ...(relacion.fecha_autorizacion
          ? { fecha_autorizacion: relacion.fecha_autorizacion }
          : {}),
      });
      toast.success("Beneficiario creado.");
      allowDirtyNavigation();
      navigate(`/app/personas/beneficiarios/${result.data.beneficiario.id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyServerErrors(
        apiError.error.details,
        form.setError as never,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (units.isLoading)
    return (
      <Page title="Nuevo beneficiario con apoderado existente">
        {unsavedChangesDialog}
        <p role="status">Cargando unidades autorizadas…</p>
      </Page>
    );
  if (units.isError)
    return (
      <Page title="Nuevo beneficiario con apoderado existente">
        {unsavedChangesDialog}
        <p role="alert">
          No fue posible cargar tus unidades autorizadas. Intenta nuevamente.
        </p>
      </Page>
    );
  const options = units.data?.data ?? [];
  if (!options.length)
    return (
      <Page title="Nuevo beneficiario con apoderado existente">
        {unsavedChangesDialog}
        <p role="alert">
          No tienes unidades autorizadas para registrar beneficiarios.
        </p>
      </Page>
    );
  const errors = form.formState.errors;
  const unit = options.find((item) => item.id === selectedUnitId);
  const unitField = form.register("beneficiario.unidad", {
    valueAsNumber: true,
  });

  return (
    <Page title="Nuevo beneficiario con apoderado existente">
      {unsavedChangesDialog}
      <p>
        Registra los datos del beneficiario y vincúlalo a un apoderado
        autorizado. No se muestran ni se envían datos de contacto del apoderado.
      </p>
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
              {...form.register("beneficiario.direccion")}
              error={errors.beneficiario?.direccion?.message}
            />
            <FormField
              label="Teléfono"
              type="tel"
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
              options={sexOptions}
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
              options={options.map((item) => ({
                value: String(item.id),
                label: `${item.nombre} · ${item.grupo_nombre} · ${item.rama_nombre}`,
              }))}
              {...unitField}
              onChange={(event) => {
                unitField.onChange(event);
              }}
              error={errors.beneficiario?.unidad?.message}
              hint={
                unit
                  ? `Rama derivada: ${unit.rama_nombre}.`
                  : "La rama se derivará de esta unidad."
              }
            />
          </div>
        </fieldset>
        <fieldset>
          <legend>Apoderado existente</legend>
          <AsyncOptionSelect
            name="apoderado"
            label="Buscar por nombre"
            value={selectedGuardianId || null}
            onChange={(id) =>
              form.setValue("apoderado", id, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            loadPage={loadApoderados}
            disabled={!selectedUnitId}
            error={errors.apoderado?.message}
            placeholder="Escribe un nombre o apellido…"
            hint={
              selectedUnitId
                ? "Se muestran todos los apoderados activos, sin importar la unidad de sus beneficiarios actuales."
                : "Selecciona una unidad para buscar apoderados."
            }
          />
        </fieldset>
        <fieldset>
          <legend>Imágenes del perfil (opcionales)</legend>
          <p>Si no subes imágenes se usarán las predeterminadas.</p>
          <div className="form-columns">
            <DropzoneFileInput label="Foto de perfil" name="beneficiario.foto" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={photoFile} hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.beneficiario?.foto?.message}
              onFileChange={(file) => form.setValue("beneficiario.foto", file, { shouldDirty: true, shouldValidate: true })} />
            <DropzoneFileInput label="Portada" name="beneficiario.portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={coverFile} hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.beneficiario?.portada?.message}
              onFileChange={(file) => form.setValue("beneficiario.portada", file, { shouldDirty: true, shouldValidate: true })} />
          </div>
        </fieldset>
        <fieldset>
          <legend>Relación y autorización</legend>
          <div className="form-grid">
            <FormSelect
              label="Parentesco"
              options={relationOptions}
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
          isSubmitting={mutation.isPending}
          submitLabel="Crear beneficiario"
        />
      </form>
    </Page>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to="/app/personas/beneficiarios" />
      <article className="home-card">
        <h1 id="form-title">{title}</h1>
        {children}
      </article>
    </section>
  );
}
