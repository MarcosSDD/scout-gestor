import { useEffect, useRef, useState, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  FiClipboard,
  FiEdit3,
  FiFlag,
  FiGitBranch,
  FiGrid,
  FiInfo,
  FiImage,
  FiUser,
  FiUserCheck,
} from "react-icons/fi";
import { toast } from "react-toastify";
import { getRamas } from "../../api/catalogosApi";
import { toApiError } from "../../api/errors";
import { applyDrfErrors } from "../../shared/forms/applyDrfErrors";
import { FormActions } from "../../shared/forms/FormActions";
import { FormErrorSummary } from "../../shared/forms/FormErrorSummary";
import { FormField } from "../../shared/forms/FormField";
import { DropzoneFileInput } from "../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../shared/forms/FormSelect";
import { UnsavedChangesDialog } from "../../shared/forms/UnsavedChangesDialog";
import { BackLink } from "../../shared/ui/BackLink";
import { ConfirmationDialog } from "../../shared/ui/ConfirmationDialog";
import { useUnsavedChanges } from "../../shared/forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../../shared/forms/useDirtyNavigationGuard";
import { PaginatedOptionPicker } from "./PaginatedOptionPicker";
import { AsyncOptionSelect } from "../../shared/forms/AsyncOptionSelect";
import {
  adultoUnidadSchema,
  miembroSchema,
  reasignacionSchema,
  subgrupoSchema,
  unidadSchema,
  type AdultoUnidadFormValues,
  type MiembroFormValues,
  type ReasignacionFormValues,
  type SubgrupoFormValues,
  type UnidadFormValues,
} from "./structuralSchemas";
import {
  useAdultoRolCommand,
  useAdultoRolQuery,
  useAdultoRolesQuery,
  useMiembroCommand,
  useMiembroQuery,
  useOptionQuery,
  useOptionPageLoader,
  useSubgrupoCommand,
  useSubgrupoQuery,
  useUnidadCommand,
  useUnidadBrandingCommand,
  useResponsableRelevoCommand,
} from "./useStructuralQueries";
import { useUnidadDetailQuery } from "./useUnidadesQuery";
import styles from "./StructuralForms.module.css";

const asId = (raw?: string) => Number(raw) || 0;
const summary = (
  errors: Record<string, { message?: string } | undefined>,
  global: string[],
) => [
  ...Object.entries(errors).flatMap(([name, value]) =>
    value?.message ? [{ name, message: value.message }] : [],
  ),
  ...global.map((message) => ({ message })),
];

export function ConfirmingBackLink({ dirty }: { dirty: boolean }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  if (!dirty)
    return (
      <BackLink to="/app/unidades" />
    );
  return (
    <>
      <BackLink buttonRef={(node) => { triggerRef.current = node; }} onClick={() => setOpen(true)} />
      <UnsavedChangesDialog
        open={open}
        restoreFocusRef={triggerRef}
        onContinueEditing={() => setOpen(false)}
        onDiscard={() => {
          allowDirtyNavigation();
          navigate("/app/unidades");
        }}
      />
    </>
  );
}
function Page({
  title,
  dirty,
  icon,
  children,
}: {
  title: string;
  dirty?: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  const unsavedChangesDialog = useUnsavedChanges(Boolean(dirty));
  return (
    <>
      {unsavedChangesDialog}
      <section
        className="home-feed form-page"
        aria-labelledby="structural-title"
      >
        <ConfirmingBackLink dirty={Boolean(dirty)} />
        <article className="home-card">
          <header className={styles.formHeader}>
            <span className={styles.formHeaderIcon} aria-hidden="true">
              {icon}
            </span>
            <h1 id="structural-title" className={styles.formHeaderTitle}>
              {title}
            </h1>
          </header>
          {children}
        </article>
      </section>
    </>
  );
}

function SectionLabel({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <p className={styles.formSectionLabel}>
      <span className={styles.formLegendIcon} aria-hidden="true">
        {icon}
      </span>
      <span>{children}</span>
    </p>
  );
}

function ContextNote({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.contextNote} role="note">
      <span className={styles.contextNoteIcon} aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
    </div>
  );
}

function State({ message }: { message: string }) {
  return (
    <Page title="Gestión estructural" icon={<FiInfo />}>
      <p role="alert">{message}</p>
    </Page>
  );
}
function useServerErrors<T extends Record<string, unknown>>(
  form: ReturnType<typeof useForm<T>>,
  fields: readonly (keyof T & string)[],
) {
  const [errors, setErrors] = useState<string[]>([]);
  return {
    errors,
    handle(error: unknown) {
      const api = toApiError(error);
      setErrors(
        applyDrfErrors(api.error.details, form.setError, fields as never),
      );
    },
  };
}
function useRamas() {
  const [ramas, setRamas] = useState<Array<{ id: number; nombre: string }>>([]);
  useEffect(() => {
    void getRamas({ activa: true })
      .then((r) => setRamas(r.data))
      .catch(() => setRamas([]));
  }, []);
  return ramas;
}

export function UnidadFormPage() {
  const { unidadId } = useParams();
  const [searchParams] = useSearchParams();
  const id = asId(unidadId);
  const editing = id > 0;
  const detail = useUnidadDetailQuery(id);
  const command = useUnidadCommand();
  const brandingCommand = useUnidadBrandingCommand(id);
  const navigate = useNavigate();
  const initialGroupId = asId(searchParams.get("grupo_id") ?? undefined);
  const initialGroupName = searchParams.get("grupo_nombre");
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
  const ramas = useRamas();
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
  if (editing && detail.isLoading) return <State message="Cargando unidad…" />;
  if (editing && (detail.isError || !detail.data?.data))
    return <State message="La unidad no está disponible o no tienes acceso." />;
  const canEditStructure = Boolean(detail.data?.meta?.permissions?.can_edit);
  const canManageBranding = Boolean(detail.data?.meta?.permissions?.can_manage_branding);
  if (editing && !canEditStructure && !canManageBranding)
    return <State message="El backend no permite editar esta unidad." />;
  const unit = detail.data?.data;
  return (
    <Page
      title={editing ? "Editar unidad" : "Nueva unidad"}
      dirty={form.formState.isDirty}
      icon={<FiFlag />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            const response = canEditStructure || !editing
              ? await command.mutateAsync({ id: editing ? id : undefined, values })
              : undefined;
            const savedId = (response as { data?: { id?: number } } | undefined)?.data?.id ?? id;
            const branding = {
              ...(values.logo instanceof File ? { logo: values.logo } : {}),
              ...(values.portada instanceof File ? { portada: values.portada } : {}),
              ...(values.restaurar_logo ? { restaurar_logo: true } : {}),
              ...(values.restaurar_portada ? { restaurar_portada: true } : {}),
            };
            if (Object.keys(branding).length && savedId) {
              if (!editing) {
                const { patchUnidadBranding } = await import("../../api/unidadesApi");
                await patchUnidadBranding(savedId, branding);
              } else await brandingCommand.mutateAsync(branding);
            }
            toast.success("Unidad guardada.");
            allowDirtyNavigation();
            navigate(
              `/app/unidades/${savedId}`,
            );
          } catch (error) {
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
                ...ramas.map((rama) => ({
                  value: String(rama.id),
                  label: rama.nombre,
                })),
              ]}
              {...form.register("rama", { valueAsNumber: true })}
              error={form.formState.errors.rama?.message}
            />
          </div>
        )}
        {canEditStructure || !editing ? <fieldset className={styles.formFieldset}>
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
                { value: "", label: "Selecciona una opción", disabled: true },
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
                setValueAs: (value) => (value === "" ? null : Number(value)),
              })}
              error={form.formState.errors.cupo_maximo?.message}
            />
          </div>
        </fieldset> : null}
        {(canManageBranding || !editing) ? <fieldset className={styles.formFieldset}>
          <legend className={styles.formLegend}>
            <span className={styles.formLegendIcon} aria-hidden="true"><FiImage /></span>
            <span>Imágenes de la unidad</span>
          </legend>
          <p className={styles.imageHint}>Si no cargas imágenes, se usarán las predeterminadas de la rama.</p>
          <div className="form-grid">
            <DropzoneFileInput label="Logo" name="logo" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={logoFile}
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={form.formState.errors.logo?.message}
              onFileChange={(file) => form.setValue("logo", file, { shouldDirty: true, shouldValidate: true })} />
            <DropzoneFileInput label="Portada" name="portada" kind="image"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024} file={portadaFile}
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={form.formState.errors.portada?.message}
              onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })} />
          </div>
          {editing ? <div className={styles.restoreOptions}>
            <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_logo")} /> Restaurar logo predeterminado</label>
            <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_portada")} /> Restaurar portada predeterminada</label>
          </div> : null}
        </fieldset> : null}
        <FormActions isSubmitting={command.isPending || brandingCommand.isPending} submitLabel="Guardar" />
      </form>
    </Page>
  );
}

export function SubgrupoFormPage() {
  const { subgrupoId, unidadId } = useParams();
  const id = asId(subgrupoId);
  const editing = id > 0;
  const detail = useSubgrupoQuery(id);
  const command = useSubgrupoCommand();
  const navigate = useNavigate();
  const form = useForm<SubgrupoFormValues>({
    resolver: zodResolver(subgrupoSchema),
    defaultValues: { unidad: asId(unidadId), nombre: "", lider_juvenil: null },
  });
  const server = useServerErrors(form, ["unidad", "nombre", "lider_juvenil"]);
  const leaderOptions = useOptionQuery("beneficiarios", { subgrupo_id: id });
  const leader = useWatch({ control: form.control, name: "lider_juvenil" });
  useEffect(() => {
    const subgroup = detail.data?.data;
    if (subgroup) form.reset(subgroup);
  }, [detail.data, form]);
  if (editing && detail.isLoading)
    return <State message="Cargando subgrupo…" />;
  if (editing && (detail.isError || !detail.data?.data))
    return (
      <State message="El subgrupo no está disponible o no tienes acceso." />
    );
  if (editing && !detail.data?.meta?.permissions?.can_assign_leader)
    return <State message="El backend no permite editar este subgrupo." />;
  return (
    <Page
      title={editing ? "Editar subgrupo" : "Nuevo subgrupo"}
      dirty={form.formState.isDirty}
      icon={<FiGrid />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            const response = (await command.mutateAsync({
              id: editing ? id : undefined,
              values,
            })) as { data?: { unidad?: number } };
            toast.success("Subgrupo guardado.");
            allowDirtyNavigation();
            navigate(
              `/app/unidades/${response.data?.unidad ?? detail.data?.data.unidad ?? asId(unidadId)}`,
            );
          } catch (error) {
            server.handle(error);
          }
        })}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        <div className={styles.formSection}>
          <SectionLabel icon={<FiEdit3 />}>Datos del subgrupo</SectionLabel>
          <FormField
            label="Nombre"
            {...form.register("nombre")}
            error={form.formState.errors.nombre?.message}
          />
          {editing ? (
            <PaginatedOptionPicker
              label="Líder juvenil"
              value={leader}
              onChange={(value) =>
                form.setValue("lider_juvenil", value, { shouldDirty: true })
              }
              query={leaderOptions}
              error={form.formState.errors.lider_juvenil?.message}
            />
          ) : (
            <ContextNote icon={<FiInfo />}>
              El liderazgo se asigna después de crear el subgrupo y agregar
              integrantes.
            </ContextNote>
          )}
        </div>
        <FormActions isSubmitting={command.isPending} submitLabel="Guardar" />
      </form>
    </Page>
  );
}

export function MiembroFormPage() {
  const { miembroId, subgrupoId, unidadId } = useParams();
  const id = asId(miembroId);
  const editing = id > 0;
  const member = useMiembroQuery(id);
  const command = useMiembroCommand();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const form = useForm<MiembroFormValues | ReasignacionFormValues>({
    resolver: zodResolver(editing ? reasignacionSchema : miembroSchema),
    defaultValues: editing
      ? { subgrupo: 0 }
      : { subgrupo: asId(subgrupoId), beneficiario: 0 },
  });
  const server = useServerErrors(
    form,
    (editing ? ["subgrupo"] : ["subgrupo", "beneficiario"]) as never,
  );
  const options = useOptionQuery(
    editing ? "destinos" : "beneficiarios",
    editing ? { miembro_id: id } : { unidad_id: asId(unidadId) },
  );
  const parentSubgrupo = useSubgrupoQuery(member.data?.data.subgrupo ?? 0);
  const selected = useWatch({
    control: form.control,
    name: editing ? "subgrupo" : "beneficiario",
  });
  if (editing && member.isLoading)
    return <State message="Cargando membresía…" />;
  if (
    editing &&
    (member.isError ||
      !member.data?.data ||
      !member.data.meta?.permissions?.can_reassign)
  )
    return <State message="No puedes reasignar esta membresía." />;
  async function save(values: MiembroFormValues | ReasignacionFormValues) {
    if (editing && !confirming) {
      setConfirming(true);
      return;
    }
    try {
      await command.mutateAsync({ id: editing ? id : undefined, values });
      toast.success("Membresía guardada.");
      allowDirtyNavigation();
      navigate(
        `/app/unidades/${asId(unidadId) || parentSubgrupo.data?.data.unidad || ""}`,
      );
    } catch (error) {
      server.handle(error);
    }
  }
  return (
    <Page
      title={editing ? "Reasignar integrante" : "Agregar integrante"}
      dirty={form.formState.isDirty}
      icon={<FiUser />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(save)}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        <div className={styles.formSection}>
          <SectionLabel icon={<FiEdit3 />}>Datos de la membresía</SectionLabel>
          {editing ? (
            <ContextNote icon={<FiUser />}>
              Integrante: {member.data?.data.beneficiario_persona_nombre}
            </ContextNote>
          ) : null}
          <PaginatedOptionPicker
            label={editing ? "Subgrupo de destino" : "Beneficiario"}
            value={selected || null}
            onChange={(value) =>
              form.setValue(editing ? "subgrupo" : "beneficiario", value, {
                shouldDirty: true,
              })
            }
            query={options}
            error={
              editing
                ? form.formState.errors.subgrupo?.message
                : (
                    form.formState.errors as {
                      beneficiario?: { message?: string };
                    }
                  ).beneficiario?.message
            }
          />
        </div>
        {confirming ? (
          <div className="confirm-dialog__inline" role="alert">
            <p>Confirma la reasignación entre la unidad de origen y destino.</p>
            <button type="submit" className="button button--primary">
              Confirmar reasignación
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </button>
          </div>
        ) : (
          <FormActions
            isSubmitting={command.isPending}
            submitLabel={
              editing ? "Reasignar integrante" : "Agregar integrante"
            }
          />
        )}
      </form>
    </Page>
  );
}

export function AdultoRolFormPage() {
  const { asignacionId, unidadId } = useParams();
  const id = asId(asignacionId);
  const editing = id > 0;
  const detail = useAdultoRolQuery(id);
  const command = useAdultoRolCommand();
  const relevo = useResponsableRelevoCommand();
  const navigate = useNavigate();
  const form = useForm<AdultoUnidadFormValues>({
    resolver: zodResolver(adultoUnidadSchema),
    defaultValues: { unidad: asId(unidadId), adulto: 0, rol: "ASISTENTE" },
  });
  const server = useServerErrors(form, ["unidad", "adulto", "rol"]);
  const adultOptionsLoader = useOptionPageLoader("adultos", {
    unidad_id: editing ? detail.data?.data.unidad : asId(unidadId),
  });
  const adult = useWatch({ control: form.control, name: "adulto" });
  const unitRoles = useAdultoRolesQuery({
    unidad_id: editing ? detail.data?.data.unidad : asId(unidadId),
  });
  const [confirmingHandoff, setConfirmingHandoff] = useState(false);
  const currentResponsible = (unitRoles.data?.data ?? []).find(
    (assignment) => assignment.rol === "RESPONSABLE",
  );
  useEffect(() => {
    const assignment = detail.data?.data;
    if (assignment)
      form.reset({
        unidad: assignment.unidad,
        adulto: assignment.adulto,
        rol: assignment.rol as AdultoUnidadFormValues["rol"],
      });
  }, [detail.data, form]);
  if (editing && detail.isLoading)
    return <State message="Cargando asignación…" />;
  if (
    editing &&
    (detail.isError ||
      !detail.data?.data ||
      !detail.data.meta?.permissions?.can_edit_role)
  )
    return <State message="No puedes editar esta asignación." />;
  return (
    <Page
      title={editing ? "Editar rol adulto" : "Asignar adulto"}
      dirty={form.formState.isDirty}
      icon={<FiUserCheck />}
    >
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          if (
            editing &&
            values.rol === "RESPONSABLE" &&
            currentResponsible &&
            currentResponsible.adulto !== values.adulto
          ) {
            setConfirmingHandoff(true);
            return;
          }
          try {
            const response = (await command.mutateAsync({
              id: editing ? id : undefined,
              values,
            })) as { data?: { unidad?: number } };
            toast.success("Asignación guardada.");
            allowDirtyNavigation();
            navigate(
              `/app/unidades/${response.data?.unidad ?? detail.data?.data.unidad ?? asId(unidadId)}`,
            );
          } catch (error) {
            server.handle(error);
          }
        })}
      >
        <FormErrorSummary
          errors={summary(form.formState.errors, server.errors)}
        />
        <div className={styles.formSection}>
          <SectionLabel icon={<FiEdit3 />}>Rol de la unidad</SectionLabel>
          {editing ? (
            <ContextNote icon={<FiUserCheck />}>
              Adulto: {detail.data?.data.adulto_persona_nombre}
            </ContextNote>
          ) : (
            <>
              <AsyncOptionSelect
                name="adulto"
                label="Adulto"
                value={adult || null}
                onChange={(value) =>
                  form.setValue("adulto", value, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                loadPage={adultOptionsLoader}
                cacheKey={asId(unidadId)}
                error={form.formState.errors.adulto?.message}
              />
              <ContextNote icon={<FiInfo />}>
                Solo se muestran adultos sin unidad asignada. Para cambiar la
                unidad de un adulto existente, edita su ficha.
              </ContextNote>
            </>
          )}
          <FormSelect
            label="Rol"
            options={[
              { value: "RESPONSABLE", label: "Responsable" },
              { value: "ASISTENTE", label: "Asistente" },
              { value: "COLABORADOR", label: "Colaborador" },
            ]}
            {...form.register("rol")}
            error={form.formState.errors.rol?.message}
          />
        </div>
        <FormActions isSubmitting={command.isPending || relevo.isPending} submitLabel="Guardar" />
      </form>
      <ConfirmationDialog
        open={confirmingHandoff}
        title="Cambiar responsable de la unidad"
        confirmLabel="Confirmar cambio"
        pendingLabel="Cambiando…"
        isPending={relevo.isPending}
        onCancel={() => setConfirmingHandoff(false)}
        onConfirm={() => {
          if (!currentResponsible) return;
          relevo.mutate({
            unidadId: detail.data?.data.unidad ?? asId(unidadId),
            nuevoResponsableAdultoId: detail.data?.data.adulto ?? adult,
            responsableActualAdultoId: currentResponsible.adulto,
          }, {
            onSuccess: (response) => {
              toast.success("Responsable de unidad relevado.");
              allowDirtyNavigation();
              navigate(`/app/unidades/${response.data.unidad}`);
            },
            onError: (error) => server.handle(error),
          });
        }}
      >
        <p>{detail.data?.data.adulto_persona_nombre ?? "Esta persona"} será responsable. {currentResponsible?.adulto_persona_nombre ?? "El responsable actual"} pasará a Asistente.</p>
      </ConfirmationDialog>
    </Page>
  );
}
