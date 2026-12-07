import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  FiClipboard,
  FiFlag,
  FiGitBranch,
  FiImage,
  FiInfo,
} from "react-icons/fi";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";

import { AsyncOptionSelect } from "../../../shared/forms/AsyncOptionSelect";
import { DropzoneFileInput } from "../../../shared/forms/DropzoneFileInput";
import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../shared/forms/FormField";
import { FormSelect } from "../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { useRamasQuery } from "../../personas/common/hooks/usePersonaQueries";
import { SectionLabel } from "../components/SectionLabel";
import { StructuralFormPage } from "../components/StructuralFormPage";
import { StructuralState } from "../components/StructuralState";
import styles from "../components/StructuralForm.module.css";
import { toApiError } from "../../../api/errors";
import { ConfirmationDialog } from "../../../shared/ui/ConfirmationDialog";
import {
  useUnidadCommand,
} from "../hooks/useStructuralMutations";
import { useOptionPageLoader } from "../hooks/useStructuralQueries";
import { useServerErrors } from "../hooks/useServerErrors";
import { useUnidadDetailQuery } from "../hooks/useUnidadesQuery";
import {
  unidadSchema,
  type UnidadFormValues,
} from "../schemas/unidadSchema";
import { asId, summary } from "../structuralFormHelpers";

export function UnidadFormPage() {
  const { unidadId } = useParams();
  const [searchParams] = useSearchParams();
  const id = asId(unidadId);
  const editing = id > 0;
  const detail = useUnidadDetailQuery(id);
  const command = useUnidadCommand();
  const navigate = useNavigate();
  const initialGroupId = asId(searchParams.get("grupo_id") ?? undefined);
  const initialGroupName = searchParams.get("grupo_nombre");
  const [showInactiveBlockedDialog, setShowInactiveBlockedDialog] =
    useState(false);
  const form = useForm<UnidadFormValues>({
    resolver: zodResolver(unidadSchema),
    defaultValues: {
      grupo: initialGroupId,
      rama: 0,
      nombre: "",
      tipo_composicion: "",
      estado: "ACTIVA",
      cupo_maximo: null,
      logo: undefined,
      portada: undefined,
      restaurar_logo: false,
      restaurar_portada: false,
    },
  });
  const server = useServerErrors(form, [
    "grupo",
    "rama",
    "nombre",
    "tipo_composicion",
    "estado",
    "cupo_maximo",
    "logo",
    "portada",
  ]);
  const groupOptionsLoader = useOptionPageLoader("grupos", {});
  const ramas = useRamasQuery();
  const group = useWatch({ control: form.control, name: "grupo" });
  const logoFile = useWatch({ control: form.control, name: "logo" });
  const portadaFile = useWatch({ control: form.control, name: "portada" });
  useEffect(() => {
    const unit = detail.data?.data;
    if (unit)
      form.reset({
        grupo: unit.grupo,
        rama: unit.rama,
        nombre: unit.nombre,
        tipo_composicion: unit.tipo_composicion,
        estado: unit.estado as UnidadFormValues["estado"],
        cupo_maximo: unit.cupo_maximo,
        logo: undefined,
        portada: undefined,
        restaurar_logo: false,
        restaurar_portada: false,
      });
  }, [detail.data, form]);
  if (editing && detail.isLoading)
    return <StructuralState message="Cargando unidad…" />;
  if (editing && (detail.isError || !detail.data?.data))
    return (
      <StructuralState message="La unidad no está disponible o no tienes acceso." />
    );
  const canEditStructure = Boolean(
    detail.data?.meta?.permissions?.can_edit,
  );
  const canManageBranding = Boolean(
    detail.data?.meta?.permissions?.can_manage_branding,
  );
  if (editing && !canEditStructure && !canManageBranding)
    return (
      <StructuralState message="El backend no permite editar esta unidad." />
    );
  const unit = detail.data?.data;
  return (
    <StructuralFormPage
      title={editing ? "Editar unidad" : "Nueva unidad"}
      dirty={form.formState.isDirty}
      backTo={editing ? `/app/unidades/${id}` : "/app/unidades"}
      icon={<FiFlag />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            const response =
              canEditStructure || canManageBranding || !editing
                ? await command.mutateAsync({
                    id: editing ? id : undefined,
                    values,
                    includeStructuralFields: canEditStructure || !editing,
                  })
                : undefined;
            const savedId =
              (response as { data?: { id?: number } } | undefined)?.data?.id ??
              id;
            if (!editing && savedId) {
              const branding = {
                ...(values.logo instanceof File ? { logo: values.logo } : {}),
                ...(values.portada instanceof File
                  ? { portada: values.portada }
                  : {}),
              };
              if (Object.keys(branding).length) {
                const { patchUnidadBranding } = await import(
                  "../../../api/unidadesApi"
                );
                await patchUnidadBranding(savedId, branding);
              }
            }
            toast.success("Unidad guardada.");
            allowDirtyNavigation();
            navigate(`/app/unidades/${savedId}`);
          } catch (error) {
            const apiError = toApiError(error);
            if (
              editing &&
              canEditStructure &&
              values.estado === "INACTIVA" &&
              isValidationError(apiError)
            ) {
              setShowInactiveBlockedDialog(true);
            }
            server.handle(error);
          }
        })}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        {editing ? (
          <dl className={styles.infoList}>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true">
                  <FiFlag />
                </span>
                <span>Grupo</span>
              </dt>
              <dd className={styles.infoValue}>{unit?.grupo_nombre}</dd>
            </div>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true">
                  <FiGitBranch />
                </span>
                <span>Rama</span>
              </dt>
              <dd className={styles.infoValue}>{unit?.rama_nombre}</dd>
            </div>
          </dl>
        ) : (
          <div className={styles.formSection}>
            <SectionLabel icon={<FiInfo />}>Contexto de la unidad</SectionLabel>
            <AsyncOptionSelect
              name="grupo"
              label="Grupo"
              value={group || null}
              onChange={(value) =>
                form.setValue("grupo", value, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
              loadPage={groupOptionsLoader}
              initialOption={
                initialGroupId && initialGroupName
                  ? { value: initialGroupId, label: initialGroupName }
                  : null
              }
              cacheKey={initialGroupId || "groups"}
              error={form.formState.errors.grupo?.message}
            />
            <FormSelect
              label="Rama"
              options={[
                { value: "", label: "Selecciona una rama" },
                ...(ramas.data?.data ?? []).map((rama) => ({
                  value: String(rama.id),
                  label: rama.nombre,
                })),
              ]}
              {...form.register("rama", { valueAsNumber: true })}
              error={
                form.formState.errors.rama?.message ??
                (ramas.isError
                  ? "No fue posible cargar las ramas."
                  : undefined)
              }
            />
          </div>
        )}
        {canEditStructure || !editing ? (
          <fieldset className={styles.formFieldset}>
            <legend className={styles.formLegend}>
              <span className={styles.formLegendIcon} aria-hidden="true">
                <FiClipboard />
              </span>
              <span>Datos de la unidad</span>
            </legend>
            <div className="form-grid">
              <FormField
                label="Nombre"
                {...form.register("nombre")}
                error={form.formState.errors.nombre?.message}
              />
              <FormSelect
                label="Estado"
                options={[
                  { value: "ACTIVA", label: "Activa" },
                  { value: "INACTIVA", label: "Inactiva" },
                ]}
                {...form.register("estado")}
                error={form.formState.errors.estado?.message}
              />
              <FormSelect
                label="Composición"
                hint="Aplica solo a beneficiarios y lideres juveniles; el equipo adulto puede ser de cualquier sexo."
                options={[
                  {
                    value: "",
                    label: "Selecciona una opción",
                    disabled: true,
                  },
                  { value: "SOLO_HOMBRES", label: "Solo hombres" },
                  { value: "SOLO_MUJERES", label: "Solo mujeres" },
                  { value: "MIXTA", label: "Mixta" },
                ]}
                {...form.register("tipo_composicion")}
                error={form.formState.errors.tipo_composicion?.message}
              />
              <FormField
                label="Cupo máximo"
                type="number"
                {...form.register("cupo_maximo", {
                  setValueAs: (value) =>
                    value === "" ? null : Number(value),
                })}
                error={form.formState.errors.cupo_maximo?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {canManageBranding || !editing ? (
          <fieldset className={styles.formFieldset}>
            <legend className={styles.formLegend}>
              <span className={styles.formLegendIcon} aria-hidden="true">
                <FiImage />
              </span>
              <span>Imágenes de la unidad</span>
            </legend>
            <p className={styles.imageHint}>
              Si no cargas imágenes, se usarán las predeterminadas de la rama.
            </p>
            <div className="form-grid">
              <DropzoneFileInput
                label="Logo"
                name="logo"
                kind="image"
                accept={{
                  "image/jpeg": [".jpg", ".jpeg"],
                  "image/png": [".png"],
                  "image/webp": [".webp"],
                }}
                maxSize={2 * 1024 * 1024}
                file={logoFile}
                hint="JPG, PNG o WebP; máximo 2 MB."
                error={form.formState.errors.logo?.message}
                onFileChange={(file) =>
                  form.setValue("logo", file, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
              <DropzoneFileInput
                label="Portada"
                name="portada"
                kind="image"
                accept={{
                  "image/jpeg": [".jpg", ".jpeg"],
                  "image/png": [".png"],
                  "image/webp": [".webp"],
                }}
                maxSize={2 * 1024 * 1024}
                file={portadaFile}
                hint="JPG, PNG o WebP; máximo 2 MB."
                error={form.formState.errors.portada?.message}
                onFileChange={(file) =>
                  form.setValue("portada", file, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
            </div>
            {editing ? (
              <div className={styles.restoreOptions}>
                <label className="form-checkbox">
                  <input type="checkbox" {...form.register("restaurar_logo")} />{" "}
                  Restaurar logo predeterminado
                </label>
                <label className="form-checkbox">
                  <input
                    type="checkbox"
                    {...form.register("restaurar_portada")}
                  />{" "}
                  Restaurar portada predeterminada
                </label>
              </div>
            ) : null}
          </fieldset>
        ) : null}
        <FormActions
          isSubmitting={command.isPending}
          submitLabel="Guardar"
        />
      </form>
      <ConfirmationDialog
        open={showInactiveBlockedDialog}
        title="No se puede inactivar la unidad"
        confirmLabel="Entendido"
        onCancel={() => setShowInactiveBlockedDialog(false)}
        onConfirm={() => setShowInactiveBlockedDialog(false)}
      >
        No se puede inactivar la unidad. Existen dirigentes y/o beneficiarios vinculados a esta unidad. Primero debes resolver sus vínculos.
      </ConfirmationDialog>
    </StructuralFormPage>
  );
}

function isValidationError(error: ReturnType<typeof toApiError>) {
  return error.error.status === 400 || error.error.code === "validation_error";
}
