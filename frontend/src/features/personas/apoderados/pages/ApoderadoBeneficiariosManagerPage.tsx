import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { FiLink, FiUserCheck, FiUserPlus } from "react-icons/fi";
import type { ApoderadoBeneficiarioListItem } from "../../../../api/personasApi";
import { toApiError } from "../../../../api/errors";
import { AsyncOptionSelect } from "../../../../shared/forms/AsyncOptionSelect";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormField } from "../../../../shared/forms/FormField";
import { FormDatePicker, FormDatePickerField } from "../../../../shared/forms/FormDatePicker";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { DetailState } from "../../../../shared/details/DetailState";
import { ApoderadoBeneficiariosList } from "../components/ApoderadoBeneficiariosList";
import {
  AccordionSection,
  RelationshipFormPage,
} from "../../common/forms/RelationshipFormLayout";
import {
  useApoderadoAltaBeneficiariosPageLoader,
  useApoderadoDetailQuery,
} from "../hooks/useApoderadosQueries";
import { useBeneficiarioAltaUnidadesQuery } from "../../beneficiarios/hooks/useBeneficiariosQueries";
import {
  useApoderadoBeneficiariosMutation,
  useBajaApoderadoBeneficiarioMutation,
} from "../hooks/useApoderadosMutations";
import { useBeneficiarioExistenteAltaMutation } from "../../beneficiarios/hooks/useBeneficiariosMutations";
import {
  beneficiarioExistenteAltaSchema,
  type BeneficiarioExistenteAltaFormValues,
} from "../../beneficiarios/schemas/beneficiariosSchemas";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import styles from "../../common/styles/RelationshipForms.module.css";

const relationOptions = [
  { value: "PADRE", label: "Padre" },
  { value: "MADRE", label: "Madre" },
  { value: "TUTOR", label: "Tutor" },
  { value: "ABUELO", label: "Abuelo/a" },
  { value: "OTRO", label: "Otro" },
];

function idFromParam(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

const sexOptions = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
  { value: "NB", label: "No binario" },
  { value: "OT", label: "Otro" },
];

export function ApoderadoBeneficiariosManagerPage() {
  const apoderadoId = idFromParam(useParams().apoderadoId);
  const navigate = useNavigate();
  const query = useApoderadoDetailQuery(apoderadoId);
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const canManage = Boolean(permissions?.can_manage_beneficiaries);
  const createRelation = useApoderadoBeneficiariosMutation(apoderadoId);
  const bajaMutation = useBajaApoderadoBeneficiarioMutation(apoderadoId);
  const loadBeneficiarios = useApoderadoAltaBeneficiariosPageLoader();
  const [beneficiarioId, setBeneficiarioId] = useState<number | null>(null);
  const [openAction, setOpenAction] = useState<"link" | "create" | null>(null);
  const [actionError, setActionError] = useState("");
  const [unlinkError, setUnlinkError] = useState("");
  const [unlinking, setUnlinking] = useState<ApoderadoBeneficiarioListItem | null>(null);
  const [motivo, setMotivo] = useState("");
  const [parentesco, setParentesco] = useState<BeneficiarioExistenteAltaFormValues["relacion"]["parentesco"]>("MADRE");
  const [autorizaSalidas, setAutorizaSalidas] = useState(false);
  const [fechaAutorizacion, setFechaAutorizacion] = useState("");

  async function associate() {
    if (!beneficiarioId) return;
    setActionError("");
    try {
      await createRelation.mutateAsync({
        apoderado: apoderadoId,
        beneficiario: beneficiarioId,
        parentesco,
        autoriza_salidas_terreno: autorizaSalidas,
        ...(fechaAutorizacion ? { fecha_autorizacion: fechaAutorizacion } : {}),
      });
      setBeneficiarioId(null);
      toast.success("Beneficiario asociado.");
    } catch (error) {
      setActionError(toApiError(error).error.message);
    }
  }

  async function confirmUnlink() {
    if (!unlinking) return;
    try {
      await bajaMutation.mutateAsync({ id: unlinking.id, motivo });
      toast.success("Beneficiario desasociado.");
      setUnlinking(null);
      setMotivo("");
      setUnlinkError("");
    } catch (error) {
      setUnlinkError(toApiError(error).error.message);
    }
  }

  if (query.isLoading || query.error || !data) {
    return (
      <DetailState
        title="la ficha de apoderado"
        isLoading={query.isLoading}
        error={query.error as never}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const name = [data.persona.nombres, data.persona.apellidos]
    .filter(Boolean)
    .join(" ");

  return (
    <RelationshipFormPage
      title="Gestionar beneficiarios"
      returnTo={`/app/personas/apoderados/${apoderadoId}`}
      intro="Gestiona los beneficiarios vinculados a este apoderado. Los resultados solo muestran nombres."
    >
      <section className={styles.beneficiaryContext} aria-label="Apoderado seleccionado">
        <FiUserCheck aria-hidden="true" />
        <div>
          <span>Apoderado</span>
          <strong>{name || "Apoderado"}</strong>
        </div>
      </section>
      <ApoderadoBeneficiariosList
        apoderadoId={apoderadoId}
        compact
        onUnlink={(relation) => {
          setUnlinking(relation);
          setMotivo("");
          setUnlinkError("");
        }}
      />
      {canManage ? (
        <div className={styles.accordion}>
          <AccordionSection
            title="Vincular beneficiario existente"
            icon={<FiLink aria-hidden="true" />}
            isOpen={openAction === "link"}
            onToggle={() => setOpenAction((current) => (current === "link" ? null : "link"))}
          >
            <AsyncOptionSelect
              name="beneficiario-existente"
              label="Buscar beneficiario"
              value={beneficiarioId}
              onChange={(id) => setBeneficiarioId(id)}
              loadPage={loadBeneficiarios}
              placeholder="Escribe un nombre o apellido…"
              hint="Solo se muestran beneficiarios disponibles en tu alcance."
            />
            <div className="form-grid">
              <FormSelect
                label="Parentesco"
                options={relationOptions}
                value={parentesco}
                onChange={(event) =>
                  setParentesco(event.target.value as BeneficiarioExistenteAltaFormValues["relacion"]["parentesco"])
                }
              />
              <FormDatePicker
                label="Fecha de autorización"
                value={fechaAutorizacion}
                onChange={setFechaAutorizacion}
              />
              <label className="form-checkbox">
                <input
                  type="checkbox"
                  checked={autorizaSalidas}
                  onChange={(event) => setAutorizaSalidas(event.target.checked)}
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
              disabled={!beneficiarioId || createRelation.isPending}
              onClick={() => void associate()}
            >
              Vincular beneficiario
            </button>
          </AccordionSection>
          <AccordionSection
            title="Crear nuevo beneficiario"
            icon={<FiUserPlus aria-hidden="true" />}
            isOpen={openAction === "create"}
            onToggle={() => setOpenAction((current) => (current === "create" ? null : "create"))}
          >
            <ContextualBeneficiaryCreate
              apoderadoId={apoderadoId}
              onCreated={() => navigate(`/app/personas/apoderados/${apoderadoId}`)}
            />
          </AccordionSection>
        </div>
      ) : null}
      {unlinking ? (
        <section
          className={styles.confirmation}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="unlink-beneficiario-title"
        >
          <h2 id="unlink-beneficiario-title">
            Desasociar a {unlinking.beneficiario_persona_nombre}
          </h2>
          <p>El perfil y sus otras relaciones no se eliminarán.</p>
          <FormField
            label="Motivo"
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            error={!motivo.trim() ? "Indica un motivo para continuar." : undefined}
          />
          {unlinkError ? (
            <p role="alert" className="form-control__error">
              {unlinkError}
            </p>
          ) : null}
          <div>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => { setUnlinking(null); setMotivo(""); setUnlinkError(""); }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="button button--danger"
              disabled={!motivo.trim() || bajaMutation.isPending}
              onClick={() => void confirmUnlink()}
            >
              Desasociar
            </button>
          </div>
        </section>
      ) : null}
    </RelationshipFormPage>
  );
}

function ContextualBeneficiaryCreate({
  apoderadoId,
  onCreated,
}: {
  apoderadoId: number;
  onCreated: (beneficiarioId: number) => void;
}) {
  const mutation = useBeneficiarioExistenteAltaMutation();
  const units = useBeneficiarioAltaUnidadesQuery();
  const form = useForm<BeneficiarioExistenteAltaFormValues>({
    resolver: zodResolver(beneficiarioExistenteAltaSchema),
    defaultValues: {
      beneficiario: {
        rut: "",
        nombres: "",
        apellidos: "",
        fecha_nacimiento: "",
        sexo: "M",
        direccion: "",
        telefono: "",
        email: "",
        fecha_ingreso: "",
        unidad: 0,
      },
      apoderado: apoderadoId,
      relacion: {
        parentesco: "MADRE",
        autoriza_salidas_terreno: false,
        fecha_autorizacion: "",
      },
    },
  });
  const selectedUnitId = useWatch({ control: form.control, name: "beneficiario.unidad" });
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);

  async function submit(values: BeneficiarioExistenteAltaFormValues) {
    const { relacion, beneficiario, apoderado } = values;
    const { unidad, ...beneficiarioData } = beneficiario;
    const result = await mutation.mutateAsync({
      unidad,
      beneficiario: beneficiarioData,
      apoderado,
      parentesco: relacion.parentesco,
      autoriza_salidas_terreno: relacion.autoriza_salidas_terreno,
      ...(relacion.fecha_autorizacion ? { fecha_autorizacion: relacion.fecha_autorizacion } : {}),
    });
    toast.success("Beneficiario creado.");
    allowDirtyNavigation();
    onCreated(result.data.beneficiario.id);
  }

  if (units.isLoading)
    return (
      <RelationshipFormPage title="Nuevo beneficiario" returnTo={`/app/personas/apoderados/${apoderadoId}`}>
        {unsavedChangesDialog}
        <p role="status">Cargando unidades autorizadas…</p>
      </RelationshipFormPage>
    );
  if (units.isError)
    return (
      <RelationshipFormPage title="Nuevo beneficiario" returnTo={`/app/personas/apoderados/${apoderadoId}`}>
        {unsavedChangesDialog}
        <p role="alert">No fue posible cargar tus unidades autorizadas. Intenta nuevamente.</p>
      </RelationshipFormPage>
    );
  const options = units.data?.data ?? [];
  if (!options.length)
    return (
      <RelationshipFormPage title="Nuevo beneficiario" returnTo={`/app/personas/apoderados/${apoderadoId}`}>
        {unsavedChangesDialog}
        <p role="alert">No tienes unidades autorizadas para registrar beneficiarios.</p>
      </RelationshipFormPage>
    );

  const errors = form.formState.errors;
  const unit = options.find((item) => item.id === selectedUnitId);
  const unitField = form.register("beneficiario.unidad", { valueAsNumber: true });

  return (
    <form className="domain-form" noValidate onSubmit={form.handleSubmit(submit)}>
      <p>
        Registra los datos del beneficiario y vincúlalo a este apoderado
        autorizado. No se muestran ni se envían datos de contacto del apoderado.
      </p>
      <fieldset>
        <legend>Datos del beneficiario</legend>
        <div className="form-grid">
          <FormField label="RUT" {...form.register("beneficiario.rut")} error={errors.beneficiario?.rut?.message} />
          <FormField label="Nombres" {...form.register("beneficiario.nombres")} error={errors.beneficiario?.nombres?.message} />
          <FormField label="Apellidos" {...form.register("beneficiario.apellidos")} error={errors.beneficiario?.apellidos?.message} />
          <FormDatePickerField label="Fecha de nacimiento" control={form.control} name="beneficiario.fecha_nacimiento" error={errors.beneficiario?.fecha_nacimiento?.message} />
          <FormField label="Dirección" {...form.register("beneficiario.direccion")} error={errors.beneficiario?.direccion?.message} />
          <FormField label="Teléfono" type="tel" {...form.register("beneficiario.telefono")} error={errors.beneficiario?.telefono?.message} />
          <FormField label="Correo" type="email" {...form.register("beneficiario.email")} error={errors.beneficiario?.email?.message} />
          <FormSelect label="Sexo" options={sexOptions} {...form.register("beneficiario.sexo")} error={errors.beneficiario?.sexo?.message} />
          <FormDatePickerField label="Fecha de ingreso" control={form.control} name="beneficiario.fecha_ingreso" error={errors.beneficiario?.fecha_ingreso?.message} />
          <FormSelect
            label="Unidad autorizada"
            options={options.map((item) => ({ value: String(item.id), label: `${item.nombre} · ${item.grupo_nombre} · ${item.rama_nombre}` }))}
            {...unitField}
            onChange={(event) => unitField.onChange(event)}
            error={errors.beneficiario?.unidad?.message}
            hint={unit ? `Rama derivada: ${unit.rama_nombre}.` : "La rama se derivará de esta unidad."}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend>Relación y autorización</legend>
        <div className="form-grid">
          <FormSelect label="Parentesco" options={relationOptions} {...form.register("relacion.parentesco")} error={errors.relacion?.parentesco?.message} />
          <FormDatePickerField label="Fecha de autorización" control={form.control} name="relacion.fecha_autorizacion" error={errors.relacion?.fecha_autorizacion?.message} />
          <label className="form-checkbox">
            <input type="checkbox" {...form.register("relacion.autoriza_salidas_terreno")} />{" "}
            Autoriza salidas a terreno
          </label>
        </div>
      </fieldset>
      <FormActions isSubmitting={mutation.isPending} submitLabel="Crear beneficiario" />
    </form>
  );
}
