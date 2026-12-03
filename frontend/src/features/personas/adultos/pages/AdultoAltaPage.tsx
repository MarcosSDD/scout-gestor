import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ReactNode } from "react";
import { useForm, useWatch, type Path } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { FiSend } from "react-icons/fi";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import type { RolUnidad } from "../../../../api/unidadesApi";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { FormCheckbox } from "../../../../shared/forms/FormCheckbox";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { BackLink } from "../../../../shared/ui/BackLink";
import { adultoAltaSchema, type AdultoAltaFormValues } from "../schemas/adultosSchemas";
import { useAdultoAltaMutation } from "../hooks/useAdultosMutations";
import { useAdultoAltaUnidadesQuery } from "../hooks/useAdultosQueries";

const sexOptions = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
];
const rolUnidadLabels: Record<RolUnidad, string> = {
  RESPONSABLE: "Responsable",
  ASISTENTE: "Asistente",
  COLABORADOR: "Colaborador",
};
const rolUnidadHints: Record<RolUnidad, string> = {
  RESPONSABLE: "Administra la unidad; solo puede existir uno.",
  ASISTENTE: "Administra la unidad.",
  COLABORADOR: "Acceso de solo lectura a la unidad.",
};
// Flat multipart contract: server errors map directly to these declared fields.
const adultoAltaFieldPaths = [
  "unidad", "rol_unidad", "rut", "nombres", "apellidos", "fecha_nacimiento", "sexo",
  "nombre_social", "direccion", "telefono", "email", "certificado_inhabilidades", "certificado_vigencia_hasta",
] as const satisfies readonly Path<AdultoAltaFormValues>[];

function summaryErrors(
  errors: Record<string, { message?: string }>,
  global: string[],
) {
  return [
    ...Object.entries(errors).map(([name, error]) => ({
      name,
      message: error?.message,
    })),
    ...global.map((message) => ({ message })),
  ];
}

export function AdultoAltaPage() {
  const navigate = useNavigate();
  const units = useAdultoAltaUnidadesQuery();
  const mutation = useAdultoAltaMutation();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<AdultoAltaFormValues>({
    resolver: zodResolver(adultoAltaSchema),
    defaultValues: {
      unidad: 0,
      rol_unidad: "ASISTENTE",
      rut: "",
      nombres: "",
      nombre_social: "",
      apellidos: "",
      fecha_nacimiento: "",
      sexo: "M",
      direccion: "",
      telefono: "",
      email: "",
      certificado_vigencia_hasta: "",
      enviar_invitacion: true,
    },
  });
  const errors = form.formState.errors;
  const options = units.data?.data ?? [];
  const selectedUnitId = useWatch({ control: form.control, name: "unidad" });
  const certificateFile = useWatch({
    control: form.control,
    name: "certificado_inhabilidades",
  });
  const photoFile = useWatch({ control: form.control, name: "foto" });
  const coverFile = useWatch({ control: form.control, name: "portada" });
  const selectedUnit = options.find((unit) => unit.id === selectedUnitId);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  // The role selector only offers the cargos the server authorizes for this unit;
  // the backend still revalidates every POST.
  useEffect(() => {
    if (!selectedUnit) return;
    const allowed = selectedUnit.roles_permitidos;
    const current = form.getValues("rol_unidad");
    if (!allowed.includes(current)) {
      form.setValue("rol_unidad", allowed[0] ?? "ASISTENTE", { shouldValidate: true });
    }
  }, [selectedUnit, form]);

  async function submit(values: AdultoAltaFormValues) {
    if (mutation.isPending) return;
    setGlobalErrors([]);
      const {
        email,
        nombre_social,
        enviar_invitacion,
      certificado_inhabilidades,
      certificado_vigencia_hasta,
      ...payload
    } = values;
    const certificate = certificado_inhabilidades && certificado_vigencia_hasta
      ? { certificado_inhabilidades, certificado_vigencia_hasta }
      : {};
    try {
      const result = await mutation.mutateAsync({
        ...payload,
        ...(nombre_social ? { nombre_social } : {}),
        ...(email ? { email } : {}),
        ...(enviar_invitacion ? { enviar_invitacion: true } : {}),
        ...certificate,
      });
      toast.success(values.sexo === "M" ? "Dirigente creado." : "Guiadora creada.");
      allowDirtyNavigation();
      navigate(`/app/personas/adultos/${result.data.adulto.id}`);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyDrfErrors(apiError.error.details, form.setError, adultoAltaFieldPaths);
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  if (units.isLoading)
    return (
      <Page title={pageTitle()}>
        {unsavedChangesDialog}
        <p role="status">Cargando unidades autorizadas…</p>
      </Page>
    );
  if (units.isError)
    return (
      <Page title={pageTitle()}>
        {unsavedChangesDialog}
        <p role="alert">No fue posible cargar tus unidades autorizadas. Intenta nuevamente.</p>
      </Page>
    );
  if (!options.length)
    return (
      <Page title={pageTitle()}>
        {unsavedChangesDialog}
        <p role="alert">No tienes unidades autorizadas para registrar dirigentes o guiadoras.</p>
      </Page>
    );

  const roleOptions = (selectedUnit?.roles_permitidos ?? ["RESPONSABLE", "ASISTENTE", "COLABORADOR"])
    .map((role) => ({ value: role, label: rolUnidadLabels[role] }));

  return (
    <Page title={pageTitle()}>
      {unsavedChangesDialog}
      <p>El perfil se asignará automáticamente según el sexo seleccionado.</p>
      <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
        <FormErrorSummary errors={summaryErrors(errors as Record<string, { message?: string }>, globalErrors)} />
        <fieldset>
          <legend>Unidad inicial</legend>
          <div className="form-grid">
            <FormSelect
              label="Unidad autorizada"
              options={options.map((unit) => ({
                value: String(unit.id),
                label: `${unit.nombre} · ${unit.grupo_nombre} · ${unit.rama_nombre}`,
              }))}
              {...form.register("unidad", { valueAsNumber: true })}
              error={errors.unidad?.message}
              hint={selectedUnit ? undefined : "La rama se determina desde la unidad autorizada."}
            />
            <FormSelect
              label="Cargo en la unidad"
              options={roleOptions}
              {...form.register("rol_unidad")}
              error={errors.rol_unidad?.message}
              hint={
                selectedUnit && selectedUnit.roles_permitidos.length
                  ? rolUnidadHints[selectedUnit.roles_permitidos[0]]
                  : "Selecciona una unidad para ver los cargos disponibles."
              }
            />
          </div>
        </fieldset>
        <fieldset>
          <legend>Acceso a la cuenta</legend>
          <FormCheckbox
            label="Enviar invitación por correo"
            icon={<FiSend />}
            {...form.register("enviar_invitacion")}
          />
          <p>La persona podrá confirmar su cuenta y definir su contraseña desde el enlace recibido.</p>
          <p>
            Activar la cuenta no otorga acceso operativo hasta contar con un
            certificado vigente.
          </p>
        </fieldset>
        <fieldset>
          <legend>Identidad</legend>
          <div className="form-grid">
            <FormField label="RUT" {...form.register("rut")} error={errors.rut?.message} />
            <FormField label="Nombres" {...form.register("nombres")} error={errors.nombres?.message} />
            <FormField label="Nombre social (opcional)" {...form.register("nombre_social")} error={errors.nombre_social?.message} />
            <FormField label="Apellidos" {...form.register("apellidos")} error={errors.apellidos?.message} />
            <FormField
              label="Fecha de nacimiento"
              type="date"
              {...form.register("fecha_nacimiento")}
              error={errors.fecha_nacimiento?.message}
            />
            <FormSelect label="Sexo" options={sexOptions} {...form.register("sexo")} error={errors.sexo?.message} />
            <FormField label="Dirección" {...form.register("direccion")} error={errors.direccion?.message} />
            <FormField label="Teléfono" type="tel" {...form.register("telefono")} error={errors.telefono?.message} />
            <FormField label="Correo" type="email" {...form.register("email")} error={errors.email?.message} />
          </div>
        </fieldset>
        <fieldset>
          <legend>Certificado de inhabilidades (opcional)</legend>
          <p>Puedes dejar ambos campos pendientes. Si informas uno, debes informar también el otro.</p>
          <div className="form-columns">
            <FormField
              label="Vigente hasta (opcional)"
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              {...form.register("certificado_vigencia_hasta")}
              error={errors.certificado_vigencia_hasta?.message}
            />
            <DropzoneFileInput
              label="Certificado PDF (opcional)"
              name="certificado_inhabilidades"
              accept={{ "application/pdf": [".pdf"] }}
              maxSize={5 * 1024 * 1024}
              file={certificateFile}
              hint="PDF; máximo 5 MB. Debe incluir también la fecha de vigencia."
              onFileChange={(file) => {
                form.setValue("certificado_inhabilidades", file as never, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
              }}
              error={errors.certificado_inhabilidades?.message}
            />
          </div>
        </fieldset>
        <fieldset>
          <legend>Imágenes del perfil (opcionales)</legend>
          <p>Si no las agregas se usarán las imágenes predeterminadas.</p>
          <div className="form-columns">
            <DropzoneFileInput label="Foto de perfil" name="foto" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={photoFile}
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.foto?.message}
              onFileChange={(file) => form.setValue("foto", file, { shouldDirty: true, shouldValidate: true })} />
            <DropzoneFileInput label="Portada" name="portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={coverFile}
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.portada?.message}
              onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })} />
          </div>
        </fieldset>
        <FormActions isSubmitting={mutation.isPending} submitLabel="Crear guiadora / dirigente" />
      </form>
    </Page>
  );
}

function pageTitle() {
  return "Nueva guiadora / dirigente";
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to="/app/personas/adultos" />
      <article className="home-card">
        <h1 id="form-title">{title}</h1>
        {children}
      </article>
    </section>
  );
}
