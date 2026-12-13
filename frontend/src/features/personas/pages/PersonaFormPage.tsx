import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../api/errors";
import { applyDrfErrors } from "../../../shared/forms/applyDrfErrors";
import { DropzoneFileInput } from "../../../shared/forms/DropzoneFileInput";
import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../shared/forms/FormField";
import { FormDatePickerField } from "../../../shared/forms/FormDatePicker";
import { FormSelect } from "../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../shared/forms/useUnsavedChanges";
import { useAuth } from "../../auth/hooks/useAuth";
import { FormPage, QueryFormState } from "../common/forms/PersonaFormLayout";
import { errorsForSummary, idFromParam, safeReturnTo } from "../common/forms/personaFormUtils";
import { usePersonaMutation } from "../common/hooks/usePersonaMutations";
import { usePersonaDetailQuery } from "../common/hooks/usePersonaQueries";
import { personaSchema, type PersonaFormValues } from "../common/schemas/personaSchemas";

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
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canPhoto = Boolean(permissions?.can_replace_photo);
  const canPortada = Boolean(permissions?.can_replace_portada);
  // The backend distinguishes own-profile media from authorized third-party
  // management and exposes the effective capability for this exact Persona.
  const canReplacePhoto = canPhoto;
  const canReplacePortada = canPortada;
  const canEditMedia = canReplacePhoto || canReplacePortada;
  const backendDenied =
    permissions?.can_edit === false && !canIdentity && !canContact && !canEditMedia;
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
      ...(canReplacePhoto && values.foto instanceof File
        ? { foto: values.foto }
        : {}),
      ...(canReplacePortada && values.portada instanceof File
        ? { portada: values.portada }
        : {}),
      ...(canReplacePhoto && values.restaurar_foto
        ? { restaurar_foto: true }
        : {}),
      ...(canReplacePortada && values.restaurar_portada
        ? { restaurar_portada: true }
        : {}),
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
    <FormPage title="Editar Perfil" returnTo={returnTo}>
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
              <FormDatePickerField label="Fecha de nacimiento" control={form.control} name="fecha_nacimiento" error={errors.fecha_nacimiento?.message} />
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
          {canReplacePhoto ? (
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
          {canReplacePortada ? (
            <DropzoneFileInput label="Portada" name="portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024}
              file={selectedCover instanceof File ? selectedCover : undefined}
              hint="JPG, PNG o WebP; máximo 2 MB." error={errors.portada?.message}
              onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })} />
          ) : null}
          {canReplacePhoto ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_foto")} /> Restaurar foto predeterminada</label> : null}
          {canReplacePortada ? <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_portada")} /> Restaurar portada predeterminada</label> : null}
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
