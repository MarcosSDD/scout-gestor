import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FiLink,
  FiUser,
  FiUserPlus,
  FiUsers,
  FiX,
  FiUserCheck,
  FiUserMinus,
  FiChevronDown,
} from "react-icons/fi";
import type { ApoderadoBeneficiarioListItem } from "../../api/personasApi";

import { toApiError } from "../../api/errors";
import {
  AsyncOptionSelect,
  type AsyncOption,
} from "../../shared/forms/AsyncOptionSelect";
import { FormActions } from "../../shared/forms/FormActions";
import { FormErrorSummary } from "../../shared/forms/FormErrorSummary";
import { FormField } from "../../shared/forms/FormField";
import { FormSelect } from "../../shared/forms/FormSelect";
import { useUnsavedChanges } from "../../shared/forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../../shared/forms/useDirtyNavigationGuard";
import { BackLink } from "../../shared/ui/BackLink";
import {
  apoderadoAltaSchema,
  type ApoderadoAltaFormValues,
} from "./personasSchemas";
import {
  useApoderadoAltaMutation,
  useApoderadoBeneficiarioMutation,
  useBajaApoderadoBeneficiarioMutation,
} from "./usePersonasMutations";
import {
  useApoderadoAltaBeneficiariosPageLoader,
  useApoderadosBeneficiarioQuery,
  useApoderadosPageLoader,
  useBeneficiarioDetailQuery,
} from "./usePersonasQueries";
import styles from "./ApoderadoAltaPage.module.css";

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

function validId(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function errorSummary(errors: unknown, global: string[]) {
  const result: { name?: string; message?: string }[] = [];
  const visit = (value: unknown, path = "") => {
    if (Array.isArray(value))
      return value.forEach((item, index) => visit(item, `${path}.${index}`));
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      if (typeof record.message === "string")
        result.push({ name: path, message: record.message });
      else
        Object.entries(record).forEach(([key, item]) =>
          visit(item, path ? `${path}.${key}` : key),
        );
    }
  };
  visit(errors);
  return [...result, ...global.map((message) => ({ message }))];
}

function applyServerErrors(
  details: unknown,
  setError: ReturnType<typeof useForm<ApoderadoAltaFormValues>>["setError"],
) {
  const global: string[] = [];
  const visit = (value: unknown, path = "") => {
    if (Array.isArray(value)) {
      if (value.every((item) => typeof item === "string")) {
        const message = value.join(" ");
        if (
          path.startsWith("apoderado.") ||
          /^relaciones\.\d+\./.test(path) ||
          path === "relaciones"
        )
          setError(path as never, { type: "server", message });
        else global.push(message);
        return;
      }
      value.forEach((item, index) => visit(item, `${path}.${index}`));
      return;
    }
    if (value && typeof value === "object") {
      Object.entries(value as Record<string, unknown>).forEach(([key, item]) =>
        visit(item, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = String(value ?? "");
    if (!message) return;
    if (
      path.startsWith("apoderado.") ||
      /^relaciones\.\d+\./.test(path) ||
      path === "relaciones"
    )
      setError(path as never, { type: "server", message });
    else global.push(message);
  };
  visit(details);
  return global;
}

export function ApoderadoAltaPage() {
  const contextBeneficiarioId = validId(useParams().beneficiarioId);
  return contextBeneficiarioId ? (
    <BeneficiarioApoderadosManager beneficiarioId={contextBeneficiarioId} />
  ) : (
    <ApoderadoAltaFormPage />
  );
}

function ApoderadoAltaFormPage() {
  const navigate = useNavigate();
  const contextBeneficiarioId = validId(useParams().beneficiarioId);
  const returnTo = contextBeneficiarioId
    ? `/app/personas/beneficiarios/${contextBeneficiarioId}`
    : "/app/personas/apoderados";
  const [selectedNames, setSelectedNames] = useState<Record<number, string>>(
    {},
  );
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const mutation = useApoderadoAltaMutation();
  const form = useForm<ApoderadoAltaFormValues>({
    resolver: zodResolver(apoderadoAltaSchema),
    defaultValues: {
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
      relaciones: contextBeneficiarioId
        ? [
            {
              beneficiario: contextBeneficiarioId,
              parentesco: "MADRE",
              autoriza_salidas_terreno: false,
              fecha_autorizacion: "",
            },
          ]
        : [],
    },
  });
  const relations = useFieldArray({
    control: form.control,
    name: "relaciones",
  });
  const selected =
    useWatch({ control: form.control, name: "relaciones" }) ?? [];
  const loadBeneficiarios = useApoderadoAltaBeneficiariosPageLoader();
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  const selectedIds = new Set(
    selected.map((relation) => relation.beneficiario),
  );

  function addBeneficiario(id: number, option?: AsyncOption) {
    if (selectedIds.has(id)) return;
    setSelectedNames((names) => ({
      ...names,
      [id]: option?.label ?? "Beneficiario seleccionado",
    }));
    relations.append({
      beneficiario: id,
      parentesco: "MADRE",
      autoriza_salidas_terreno: false,
      fecha_autorizacion: "",
    });
  }

  async function submit(values: ApoderadoAltaFormValues) {
    if (mutation.isPending) return;
    setGlobalErrors([]);
    try {
      const { email, ...apoderado } = values.apoderado;
      const result = await mutation.mutateAsync({
        apoderado: {
          ...apoderado,
          ...(email ? { email } : {}),
        },
        relaciones: values.relaciones.map(
          ({ fecha_autorizacion, ...relation }) => ({
            ...relation,
            ...(fecha_autorizacion ? { fecha_autorizacion } : {}),
          }),
        ),
      });
      toast.success("Apoderado creado.");
      allowDirtyNavigation();
      navigate(
        contextBeneficiarioId
          ? returnTo
          : `/app/personas/apoderados/${result.data.apoderado.id}`,
      );
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyServerErrors(apiError.error.details, form.setError);
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }

  const errors = form.formState.errors;
  return (
    <Page title="Nuevo apoderado" returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormErrorSummary errors={errorSummary(errors, globalErrors)} />
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>
            <span className={styles.legendIcon} aria-hidden="true">
              <FiUser />
            </span>
            <span>Datos del apoderado</span>
          </legend>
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
            <FormSelect
              label="Sexo"
              options={sexOptions}
              {...form.register("apoderado.sexo")}
              error={errors.apoderado?.sexo?.message}
            />
            <FormField
              label="Dirección"
              {...form.register("apoderado.direccion")}
              error={errors.apoderado?.direccion?.message}
            />
            <FormField
              label="Teléfono"
              type="tel"
              {...form.register("apoderado.telefono")}
              error={errors.apoderado?.telefono?.message}
            />
            <FormField
              label="Correo"
              type="email"
              {...form.register("apoderado.email")}
              error={errors.apoderado?.email?.message}
            />
          </div>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>
            <span className={styles.legendIcon} aria-hidden="true">
              <FiUsers />
            </span>
            <span>Beneficiarios y autorizaciones</span>
          </legend>
          <AsyncOptionSelect
            name="beneficiario"
            label="Buscar y agregar beneficiario"
            value={null}
            onChange={addBeneficiario}
            loadPage={loadBeneficiarios}
            error={errors.relaciones?.message}
            placeholder="Escribe un nombre o apellido…"
            hint="Al seleccionar, el beneficiario se agrega a la lista de relaciones."
          />
          {!relations.fields.length ? (
            <p className={styles.emptyState} role="status">
              Aún no has agregado beneficiarios.
            </p>
          ) : null}
          {relations.fields.map((field, index) => (
            <section
              key={field.id}
              className={styles.relationCard}
              aria-label={`Relación ${index + 1}`}
            >
              <header className={styles.relationHeader}>
                <h3>
                  <span className={styles.relationIcon} aria-hidden="true">
                    <FiUser />
                  </span>
                  {selectedNames[field.beneficiario] ??
                    "Beneficiario seleccionado"}
                </h3>
                {field.beneficiario !== contextBeneficiarioId ? (
                  <button
                    className={styles.removeButton}
                    type="button"
                    onClick={() => relations.remove(index)}
                  >
                    <FiX aria-hidden="true" /> Quitar
                  </button>
                ) : null}
              </header>
              <div className="form-grid">
                <FormSelect
                  label="Parentesco"
                  options={relationOptions}
                  {...form.register(`relaciones.${index}.parentesco`)}
                  error={errors.relaciones?.[index]?.parentesco?.message}
                />
                <FormField
                  label="Fecha de autorización"
                  type="date"
                  {...form.register(`relaciones.${index}.fecha_autorizacion`)}
                  error={
                    errors.relaciones?.[index]?.fecha_autorizacion?.message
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
              </div>
              {field.beneficiario === contextBeneficiarioId ? (
                <p className={styles.contextNote} role="note">
                  <FiLink aria-hidden="true" /> Este beneficiario está vinculado
                  desde su ficha.
                </p>
              ) : null}
            </section>
          ))}
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Crear apoderado"
        />
      </form>
    </Page>
  );
}

function BeneficiarioApoderadosManager({
  beneficiarioId,
}: {
  beneficiarioId: number;
}) {
  const beneficiary = useBeneficiarioDetailQuery(beneficiarioId);
  const relations = useApoderadosBeneficiarioQuery(beneficiarioId);
  const createRelation = useApoderadoBeneficiarioMutation(beneficiarioId);
  const deactivateRelation =
    useBajaApoderadoBeneficiarioMutation(beneficiarioId);
  const loadApoderados = useApoderadosPageLoader();
  const [guardianId, setGuardianId] = useState<number | null>(null);
  const [unlinking, setUnlinking] =
    useState<ApoderadoBeneficiarioListItem | null>(null);
  const [motivo, setMotivo] = useState("");
  const [actionError, setActionError] = useState("");
  const [openAction, setOpenAction] = useState<"link" | "create" | null>(
    null,
  );
  const form = useForm<ApoderadoAltaFormValues>({
    resolver: zodResolver(apoderadoAltaSchema),
    defaultValues: {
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
      relaciones: [
        {
          beneficiario: beneficiarioId,
          parentesco: "MADRE",
          autoriza_salidas_terreno: false,
          fecha_autorizacion: "",
        },
      ],
    },
  });
  const activeRelations = relations.data?.data ?? [];
  const canManage = Boolean(
    beneficiary.data?.meta?.permissions?.can_add_apoderado,
  );
  const name =
    beneficiary.data?.data.persona.nombres &&
    beneficiary.data?.data.persona.apellidos
      ? `${beneficiary.data.data.persona.nombres} ${beneficiary.data.data.persona.apellidos}`
      : "Beneficiario";
  const selected = useWatch({ control: form.control, name: "relaciones.0" });

  async function associate() {
    if (!guardianId || createRelation.isPending) return;
    setActionError("");
    try {
      await createRelation.mutateAsync({
        apoderado: guardianId,
        beneficiario: beneficiarioId,
        parentesco: selected.parentesco,
        autoriza_salidas_terreno: selected.autoriza_salidas_terreno,
        ...(selected.fecha_autorizacion
          ? { fecha_autorizacion: selected.fecha_autorizacion }
          : {}),
      });
      setGuardianId(null);
      toast.success("Apoderado asociado.");
    } catch (error) {
      setActionError(toApiError(error).error.message);
    }
  }

  function toggleAction(action: "link" | "create") {
    setOpenAction((current) => (current === action ? null : action));
  }

  return (
    <Page
      title="Gestionar apoderados"
      returnTo={`/app/personas/beneficiarios/${beneficiarioId}`}
    >
      <section
        className={styles.beneficiaryContext}
        aria-label="Beneficiario seleccionado"
      >
        <FiUserCheck aria-hidden="true" />
        <div>
          <span>Beneficiario</span>
          <strong>{name}</strong>
        </div>
      </section>
      {relations.isLoading ? <p role="status">Cargando apoderados…</p> : null}
      {relations.isError ? (
        <p role="alert">
          No fue posible cargar los apoderados. Intenta nuevamente.
        </p>
      ) : null}
      {!relations.isLoading && !relations.isError ? (
        <section
          className={styles.associatedSection}
          aria-labelledby="associated-guardians"
        >
          <h2 id="associated-guardians">
            Apoderados asociados <span>{activeRelations.length}</span>
          </h2>
          {activeRelations.map((relation) => (
            <article className={styles.associatedCard} key={relation.id}>
              <div>
                <strong>{relation.apoderado_persona_nombre}</strong>
                <span>
                  {relationOptions.find(
                    (option) => option.value === relation.parentesco,
                  )?.label ?? relation.parentesco}
                </span>
              </div>
              {canManage && activeRelations.length > 1 ? (
                <button
                  className={styles.removeButton}
                  type="button"
                  onClick={() => {
                    setUnlinking(relation);
                    setMotivo("");
                    setActionError("");
                  }}
                >
                  <FiUserMinus aria-hidden="true" /> Desasociar
                </button>
              ) : null}
            </article>
          ))}
          {activeRelations.length === 1 ? (
            <p className={styles.contextNote}>
              <FiLink aria-hidden="true" /> Asocia otro apoderado antes de
              desvincular el actual.
            </p>
          ) : null}
        </section>
      ) : null}
      {canManage ? (
        <div className={styles.accordion}>
          <AccordionSection
            title="Vincular apoderado existente"
            icon={<FiLink aria-hidden="true" />}
            isOpen={openAction === "link"}
            onToggle={() => toggleAction("link")}
          >
            <AsyncOptionSelect
              name="apoderado-existente"
              label="Buscar apoderado"
              value={guardianId}
              onChange={(id) => setGuardianId(id)}
              loadPage={loadApoderados}
              placeholder="Escribe un nombre o apellido…"
              hint="Solo se muestran apoderados disponibles en tu alcance."
            />
            <div className="form-grid">
              <FormSelect
                label="Parentesco"
                options={relationOptions}
                {...form.register("relaciones.0.parentesco")}
              />
              <FormField
                label="Fecha de autorización"
                type="date"
                {...form.register("relaciones.0.fecha_autorizacion")}
              />
              <label className="form-checkbox">
                <input
                  type="checkbox"
                  {...form.register("relaciones.0.autoriza_salidas_terreno")}
                />{" "}
                Autoriza salidas a terreno
              </label>
            </div>
            {actionError ? (
              <p role="alert" className="form-control__error">
                {actionError}
              </p>
            ) : null}
            <button
              type="button"
              className="button button--secondary"
              disabled={!guardianId || createRelation.isPending}
              onClick={associate}
            >
              Vincular apoderado
            </button>
          </AccordionSection>
          <AccordionSection
            title="Crear nuevo apoderado"
            icon={<FiUserPlus aria-hidden="true" />}
            isOpen={openAction === "create"}
            onToggle={() => toggleAction("create")}
          >
            <ContextualGuardianCreate beneficiarioId={beneficiarioId} />
          </AccordionSection>
        </div>
      ) : null}
      {unlinking ? (
        <section
          className={styles.confirmation}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="unlink-title"
        >
          <h2 id="unlink-title">
            Desasociar a {unlinking.apoderado_persona_nombre}
          </h2>
          <p>El perfil y sus otras relaciones no se eliminarán.</p>
          <FormField
            label="Motivo"
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            error={
              !motivo.trim() ? "Indica un motivo para continuar." : undefined
            }
          />
          <div>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setUnlinking(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="button button--danger"
              disabled={!motivo.trim() || deactivateRelation.isPending}
              onClick={async () => {
                try {
                  await deactivateRelation.mutateAsync({
                    id: unlinking.id,
                    motivo,
                  });
                  toast.success("Apoderado desasociado.");
                  setUnlinking(null);
                } catch (error) {
                  setActionError(toApiError(error).error.message);
                }
              }}
            >
              Desasociar
            </button>
          </div>
        </section>
      ) : null}
    </Page>
  );
}

export function AccordionSection({
  title,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  const headingId = useId();
  return (
    <section className={styles.accordionSection}>
      <h2 id={headingId} className={styles.accordionHeading}>
        <button
          type="button"
          className={styles.accordionToggle}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className={styles.accordionTitle}>
            {icon}
            {title}
          </span>
          <FiChevronDown className={styles.accordionChevron} aria-hidden="true" />
        </button>
      </h2>
      <div
        id={panelId}
        className={styles.accordionPanel}
        role="region"
        aria-labelledby={headingId}
        hidden={!isOpen}
      >
        {children}
      </div>
    </section>
  );
}

function ContextualGuardianCreate({
  beneficiarioId,
}: {
  beneficiarioId: number;
}) {
  const mutation = useApoderadoAltaMutation();
  const form = useForm<ApoderadoAltaFormValues>({
    resolver: zodResolver(apoderadoAltaSchema),
    defaultValues: {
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
      relaciones: [
        {
          beneficiario: beneficiarioId,
          parentesco: "MADRE",
          autoriza_salidas_terreno: false,
          fecha_autorizacion: "",
        },
      ],
    },
  });
  const relation = useWatch({ control: form.control, name: "relaciones.0" });
  return (
    <form
      className="domain-form"
      noValidate
      onSubmit={form.handleSubmit(async (values) => {
        const { email, ...apoderado } = values.apoderado;
        await mutation.mutateAsync({
          apoderado: { ...apoderado, ...(email ? { email } : {}) },
          relaciones: [
            {
              ...relation,
              ...(relation.fecha_autorizacion
                ? { fecha_autorizacion: relation.fecha_autorizacion }
                : {}),
            },
          ],
        });
        form.reset();
        toast.success("Apoderado creado y asociado.");
      })}
    >
      <div className="form-grid">
        <FormField
          label="RUT"
          {...form.register("apoderado.rut")}
          error={form.formState.errors.apoderado?.rut?.message}
        />
        <FormField
          label="Nombres"
          {...form.register("apoderado.nombres")}
          error={form.formState.errors.apoderado?.nombres?.message}
        />
        <FormField
          label="Apellidos"
          {...form.register("apoderado.apellidos")}
          error={form.formState.errors.apoderado?.apellidos?.message}
        />
        <FormField
          label="Fecha de nacimiento"
          type="date"
          {...form.register("apoderado.fecha_nacimiento")}
          error={form.formState.errors.apoderado?.fecha_nacimiento?.message}
        />
        <FormSelect
          label="Sexo"
          options={sexOptions}
          {...form.register("apoderado.sexo")}
        />
        <FormField
          label="Dirección"
          {...form.register("apoderado.direccion")}
          error={form.formState.errors.apoderado?.direccion?.message}
        />
        <FormField
          label="Teléfono"
          type="tel"
          {...form.register("apoderado.telefono")}
          error={form.formState.errors.apoderado?.telefono?.message}
        />
        <FormField
          label="Correo"
          type="email"
          {...form.register("apoderado.email")}
        />
      </div>
      <div className="form-grid">
        <FormSelect
          label="Parentesco"
          options={relationOptions}
          {...form.register("relaciones.0.parentesco")}
        />
        <FormField
          label="Fecha de autorización"
          type="date"
          {...form.register("relaciones.0.fecha_autorizacion")}
        />
        <label className="form-checkbox">
          <input
            type="checkbox"
            {...form.register("relaciones.0.autoriza_salidas_terreno")}
          />{" "}
          Autoriza salidas a terreno
        </label>
      </div>
      <FormActions
        isSubmitting={mutation.isPending}
        submitLabel="Crear y asociar"
      />
    </form>
  );
}

export function Page({
  title,
  children,
  returnTo,
  intro,
}: {
  title: string;
  children: ReactNode;
  returnTo: string;
  intro?: string;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to={returnTo} />
      <article className="home-card">
        <header className={styles.header}>
          <span className={styles.headerIcon} aria-hidden="true">
            <FiUserPlus />
          </span>
          <div>
            <h1 id="form-title" className={styles.title}>
              {title}
            </h1>
            <p className={styles.intro}>{intro ?? "Registra un apoderado y las relaciones con sus beneficiarios. Los resultados solo muestran nombres."}</p>
          </div>
        </header>
        {children}
      </article>
    </section>
  );
}
