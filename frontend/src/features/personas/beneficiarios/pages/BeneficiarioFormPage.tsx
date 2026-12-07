import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { FiGitBranch, FiGrid, FiMapPin } from "react-icons/fi";

import { toApiError } from "../../../../api/errors";
import { DetailFields } from "../../../../shared/details/DetailFields";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { FormPage, QueryFormState } from "../../common/forms/PersonaFormLayout";
import { idFromParam } from "../../common/forms/personaFormUtils";
import { nestedErrorsForSummary } from "../../common/forms/nestedErrorsForSummary";
import styles from "../../common/styles/PersonaForms.module.css";
import { applyBeneficiarioEdicionServerErrors } from "../forms/applyBeneficiarioEdicionServerErrors";
import { useBeneficiarioEdicionMutation } from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioEdicionQuery } from "../hooks/useBeneficiariosQueries";
import { beneficiarioEdicionPayloadSchema, beneficiarioEdicionSchema, type BeneficiarioEdicionFormValues } from "../schemas/beneficiariosSchemas";

export function BeneficiarioFormPage() {
  const id = idFromParam(useParams().beneficiarioId);
  const returnTo = `/app/personas/beneficiarios/${id}`;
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
  const availableUnits = canReassignUnit ? data?.unidades_disponibles : undefined;
  const canChooseUnit = Boolean(availableUnits);
  useEffect(() => {
    if (!data || form.formState.isDirty) return;
    form.reset({
      persona: {
        ...(canIdentity
          ? {
              nombres: data.persona?.nombres ?? "",
              rut: data.persona?.rut ?? "",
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
        ? {
            fecha_ingreso: data.beneficiario?.fecha_ingreso ?? "",
            ...(canChooseUnit ? { unidad: data.contexto?.unidad.id ?? undefined } : {}),
          }
        : canChooseUnit
          ? { unidad: data.contexto?.unidad.id ?? undefined }
          : {},
      foto: undefined,
      portada: undefined,
      restaurar_foto: false,
      restaurar_portada: false,
    });
  }, [canChooseUnit, canContact, canIdentity, canProfileData, data, form]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar beneficiario"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
          returnTo={returnTo}
        />
      </>
    );
  if (!data)
    return (
      <FormPage title="Editar beneficiario" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  const dirty = form.formState.dirtyFields;
  const errors = form.formState.errors;
  const hasEditableSection = canIdentity || canContact || canProfileData || canChooseUnit || canPhoto || canPortada;
  async function submit(values: BeneficiarioEdicionFormValues) {
    setGlobalErrors([]);
    const persona = {
      ...(canIdentity && dirty.persona?.nombres
        ? { nombres: values.persona.nombres }
        : {}),
      ...(canIdentity && dirty.persona?.rut ? { rut: values.persona.rut } : {}),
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
    const beneficiario = {
      ...(canProfileData && dirty.beneficiario?.fecha_ingreso
        ? { fecha_ingreso: values.beneficiario.fecha_ingreso }
        : {}),
      ...(canChooseUnit && dirty.beneficiario?.unidad
        ? { unidad: values.beneficiario.unidad }
        : {}),
    };
    const payload = beneficiarioEdicionPayloadSchema.parse({
      ...(Object.keys(persona).length ? { persona } : {}),
      ...(Object.keys(beneficiario).length ? { beneficiario } : {}),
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
      navigate(returnTo);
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
    <FormPage title="Editar beneficiario" returnTo={returnTo}>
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
                  label="RUT"
                  {...form.register("persona.rut")}
                  error={errors.persona?.rut?.message}
                />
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
          {canProfileData || canChooseUnit ? (
            <fieldset>
              <legend>Datos de beneficiario</legend>
              <div className="form-grid">
                {canProfileData ? (
                  <FormField
                    label="Fecha de ingreso"
                    type="date"
                    {...form.register("beneficiario.fecha_ingreso")}
                    error={errors.beneficiario?.fecha_ingreso?.message}
                  />
                ) : null}
                {canChooseUnit ? (
                  <FormSelect
                    label="Unidad autorizada"
                    options={availableUnits!.map((unit) => ({
                      value: String(unit.id),
                      label: `${unit.nombre} · ${unit.rama.nombre}`,
                    }))}
                    {...form.register("beneficiario.unidad", { valueAsNumber: true })}
                    error={errors.beneficiario?.unidad?.message}
                    hint="La rama se derivará de la unidad seleccionada."
                  />
                ) : null}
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
