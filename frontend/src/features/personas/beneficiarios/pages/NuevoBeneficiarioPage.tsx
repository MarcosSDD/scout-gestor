import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { FiLink, FiUserPlus } from "react-icons/fi";

import { toApiError } from "../../../../api/errors";
import { AsyncOptionSelect } from "../../../../shared/forms/AsyncOptionSelect";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { AccordionSection } from "../../common/forms/RelationshipFormLayout";
import { FormPage } from "../../common/forms/PersonaFormLayout";
import { errorsForSummary } from "../../common/forms/personaFormUtils";
import styles from "../../common/styles/RelationshipForms.module.css";
import { applyAltaServerErrors } from "../forms/applyBeneficiarioAltaServerErrors";
import { useBeneficiarioAltaMutation, useBeneficiarioExistenteAltaMutation } from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioAltaApoderadosPageLoader, useBeneficiarioAltaUnidadesQuery } from "../hooks/useBeneficiariosQueries";
import { beneficiarioAltaSchema, beneficiarioAltaUnificadaSchema, type BeneficiarioAltaUnificadaFormValues } from "../schemas/beneficiariosSchemas";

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
        <div className={styles.accordion}>
          <AccordionSection
            title="Vincular apoderado existente"
            icon={<FiLink aria-hidden="true" />}
            isOpen={guardianMode === "existente"}
            onToggle={() =>
              form.setValue("modo_apoderado", "existente", {
              })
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
          <AccordionSection
            title="Crear nuevo apoderado"
            icon={<FiUserPlus aria-hidden="true" />}
            isOpen={guardianMode === "nuevo"}
            onToggle={() =>
              form.setValue("modo_apoderado", "nuevo", {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          >
            <fieldset>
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
            </fieldset>
          </AccordionSection>
        </div>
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
