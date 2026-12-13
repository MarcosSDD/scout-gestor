import { FiActivity, FiBriefcase, FiCalendar, FiCheckCircle, FiCheckSquare, FiChevronLeft, FiChevronRight, FiEdit2, FiFlag, FiGitBranch, FiGrid, FiInfo, FiMapPin, FiPlus, FiSlash, FiTool, FiUserCheck, FiUserPlus, FiUsers } from "react-icons/fi";
import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CicloAsociado } from "../../progresiones/components/CicloAsociado";
import progressionStyles from "../../progresiones/components/RecentProgressions.module.css";
import { useProgresionesQuery } from "../../progresiones/hooks/useProgresionesQueries";
import { progressionTypeLabels } from "../../progresiones/progresionPresentation";

import type { ApoderadoBeneficiarioListItem, BeneficiarioDetail, RegistroProgresion } from "../../../../api/personasApi";
import type { DetailPermissions } from "../../../../api/types";
import { DetailFields, type DetailItem } from "../../../../shared/details/DetailFields";
import { DetailState } from "../../../../shared/details/DetailState";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useDetailSection } from "../../../../shared/details/useDetailSection";
import { BackLink } from "../../../../shared/ui/BackLink";
import { PersonProfileHeaderCard } from "../../../../shared/ui/PersonProfileHeaderCard";
import type { ProfileHeaderAction, ProfileHeaderNavigationItem } from "../../../../shared/ui/ProfileHeaderCard";
import { AuthContext } from "../../../auth/session/AuthContext";
import { useApoderadoDetailQuery, useApoderadosBeneficiarioQuery } from "../../apoderados/hooks/useApoderadosQueries";
import { idFromParam, personItems, personName } from "../../common/personaDetailPresentation";
import { useAuthorizedPersonaCover, useAuthorizedPersonaPhoto } from "../../common/hooks/useAuthorizedPersonaPhoto";
import styles from "../../common/styles/PersonaDetailPage.module.css";
import { BeneficiarioDeactivationDialog } from "./BeneficiarioDeactivationDialog";
import {
  useBeneficiarioDeactivationMutation,
  useBeneficiarioReactivationMutation,
} from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioDetailQuery } from "../hooks/useBeneficiariosQueries";

const beneficiaryBaseSections = ["informacion", "apoderado", "ficha-medica"] as const;
const beneficiaryProgressionSection = "progresiones" as const;
type BeneficiarySection = (typeof beneficiaryBaseSections)[number] | typeof beneficiaryProgressionSection;

export function BeneficiarioDetailPage() {
  const user = useContext(AuthContext)?.user;
  const { beneficiarioId } = useParams();
  const query = useBeneficiarioDetailQuery(idFromParam(beneficiarioId));
  const data = query.data?.data;
  const person = data?.persona;
  const permissions = query.data?.meta?.permissions;
  const isGuardianOnly = Boolean(
    user?.is_apoderado &&
      !user.is_staff &&
      !user.is_superuser &&
      !user.responsable_grupo_ids.length &&
      !user.unidad_roles.length,
  );
  if (query.isLoading || query.error)
    return (
      <DetailState
        title="la ficha de beneficiario"
        isLoading={query.isLoading}
        error={query.error as never}
        onRetry={() => void query.refetch()}
      />
    );
  if (!data || !person) return null;
  return (
    <BeneficiarioDetailLayout
      data={data}
      permissions={permissions}
      apoderadosActivos={query.data?.meta?.deactivation?.apoderados_activos ?? 0}
      apoderadosQueSeDeshabilitaran={query.data?.meta?.deactivation?.apoderados_que_se_deshabilitaran ?? 0}
      backTo={isGuardianOnly ? "/app" : "/app/personas/beneficiarios"}
      backLabel={isGuardianOnly ? "inicio" : "beneficiarios"}
    />
  );
}

function BeneficiarioDetailLayout({
  data,
  permissions,
  apoderadosActivos,
  apoderadosQueSeDeshabilitaran,
  backTo,
  backLabel,
}: {
  data: BeneficiarioDetail;
  permissions?: DetailPermissions;
  apoderadosActivos: number;
  apoderadosQueSeDeshabilitaran: number;
  backTo: string;
  backLabel: string;
}) {
  const navigate = useNavigate();
  const [isDeactivationOpen, setIsDeactivationOpen] = useState(false);
  const deactivation = useBeneficiarioDeactivationMutation(data.id);
  const reactivation = useBeneficiarioReactivationMutation(data.id);
  const name = personName(data.persona) || "Beneficiario";
  const photoSrc = useAuthorizedPersonaPhoto({
    personaId: data.persona.id,
    available: data.persona.foto_disponible,
    canDownload: permissions?.can_download_photo,
    version: data.persona.updated_at,
  });
  const coverSrc = useAuthorizedPersonaCover({
    personaId: data.persona.id,
    available: data.persona.portada_disponible,
    canDownload: permissions?.can_download_portada,
    version: data.persona.updated_at,
  });
  const actions: ProfileHeaderAction[] = [
    ...(permissions?.can_edit
      ? [
          {
            label: "Editar",
            to: `/app/personas/beneficiarios/${data.id}/editar`,
            icon: <FiEdit2 />,
          },
        ]
      : []),
    ...(permissions?.can_reassign_unit
      ? [
          {
            label: "Unidad",
            to: `/app/personas/beneficiarios/${data.id}/asignacion`,
            icon: <FiMapPin />,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(permissions?.can_add_apoderado
      ? [
          {
            label: "Apoderado",
            to: `/app/personas/beneficiarios/${data.id}/apoderados/nuevo`,
            icon: <FiUserPlus />,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(data.activo !== false && permissions?.can_deactivate
      ? [
          {
            label: "Desactivar",
            onClick: () => setIsDeactivationOpen(true),
            icon: <FiSlash />,
            variant: "danger" as const,
          },
        ]
      : []),
    ...(data.activo === false && permissions?.can_reactivate
      ? [
          {
            label: reactivation.isPending ? "Activando…" : "Activar",
            onClick: () => void reactivation.mutateAsync(),
            icon: <FiCheckCircle />,
            variant: "secondary" as const,
          },
        ]
      : []),
  ];
  const visibleSections: readonly BeneficiarySection[] = permissions?.can_manage_progression
    ? [...beneficiaryBaseSections, beneficiaryProgressionSection]
    : beneficiaryBaseSections;
  const section = useDetailSection<BeneficiarySection>(visibleSections, "informacion", {
    ready: true,
  });
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Acerca de", ...section.link("informacion") },
    { id: "apoderado", label: "Apoderado", ...section.link("apoderado") },
    { id: "ficha-medica", label: "Ficha médica", ...section.link("ficha-medica") },
    ...(permissions?.can_manage_progression
      ? [
          {
            id: "progresiones",
            label: "Progresiones",
            ...section.link("progresiones"),
          },
        ]
      : []),
  ];
  return (
    <section
      className={`home-feed ${styles.page}`}
      aria-label={`Ficha de ${name}`}
    >
      <PersonProfileHeaderCard
        name={name}
        role="Beneficiario"
        headingAs="h1"
        coverSrc={coverSrc}
        coverFallbackSrc="/images/login-bg.jpg"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
        navigation={navigation}
      />
      <BeneficiarioDeactivationDialog
        open={isDeactivationOpen}
        isPending={deactivation.isPending}
        apoderadosActivos={apoderadosActivos}
        apoderadosQueSeDeshabilitaran={apoderadosQueSeDeshabilitaran}
        onCancel={() => setIsDeactivationOpen(false)}
        onConfirm={async (motivoBaja) => {
          await deactivation.mutateAsync({ motivo_baja: motivoBaja });
          navigate(backTo, { replace: true });
        }}
      />
      {section.current === "informacion" ? (
        <section
        id="informacion"
        className={`home-card ${styles.section}`}
        tabIndex={-1}
        aria-labelledby="beneficiary-information-title"
        >
          <SectionHeader
            id="beneficiary-information-title"
            title="Información del beneficiario"
            icon={<FiInfo />}
          />
          <DetailFields
            items={[
              ...personItems(data.persona),
              { label: "Rama", value: data.rama_nombre, icon: <FiGitBranch /> },
              { label: "Unidad", value: data.unidad_nombre, icon: <FiGrid /> },
              { label: "Grupo", value: data.grupo_nombre, icon: <FiFlag /> },
              {
                label: "Ingreso",
                value: data.fecha_ingreso,
                icon: <FiCalendar />,
              },
            ]}
          />
        </section>
      ) : null}
      {section.current === "progresiones" &&
      permissions?.can_manage_progression ? (
        <RecentProgressions
        beneficiarioId={data.id}
        />
      ) : null}
      {section.current === "apoderado" ? (
        <BeneficiarioApoderados beneficiarioId={data.id} />
      ) : null}
      {section.current === "ficha-medica" ? <MedicalRecordPlaceholder /> : null}
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
    </section>
  );
}

function BeneficiarioApoderados({ beneficiarioId }: { beneficiarioId: number }) {
  const relations = useApoderadosBeneficiarioQuery(beneficiarioId);
  return (
    <section
      id="apoderado"
      className={`home-card ${styles.section}`}
      tabIndex={-1}
      aria-labelledby="beneficiary-guardian-title"
    >
      <SectionHeader
        id="beneficiary-guardian-title"
        title="Apoderado"
        icon={<FiUserCheck />}
      />
      {relations.isLoading ? <p role="status">Cargando apoderados…</p> : null}
      {relations.isError ? (
        <p role="alert">No fue posible cargar los apoderados.</p>
      ) : null}
      {!relations.isLoading && !relations.isError && !relations.data?.data.length ? (
        <p>No hay apoderados registrados para este beneficiario.</p>
      ) : null}
      {relations.data?.data.length ? (
        <div className={styles.guardianList}>
          {relations.data.data.map((relation) => (
            <BeneficiarioApoderadoCard key={relation.id} relation={relation} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function BeneficiarioApoderadoCard({
  relation,
}: {
  relation: ApoderadoBeneficiarioListItem;
}) {
  const apoderado = useApoderadoDetailQuery(relation.apoderado);
  const data = apoderado.data?.data;
  const commonItems: DetailItem[] = [
    { label: "Parentesco", value: relation.parentesco, icon: <FiUsers /> },
    {
      label: "Autoriza salidas a terreno",
      value: relation.autoriza_salidas_terreno,
      icon: <FiCheckCircle />,
    },
    {
      label: "Fecha de autorización",
      value: relation.fecha_autorizacion,
      icon: <FiCalendar />,
    },
  ];
  return (
    <article className={styles.guardianCard} aria-labelledby={`guardian-${relation.id}-title`}>
      <h3 id={`guardian-${relation.id}-title`}>{relation.apoderado_persona_nombre}</h3>
      {apoderado.isLoading ? <p role="status">Cargando datos del apoderado…</p> : null}
      {apoderado.isError ? (
        <>
          <DetailFields items={commonItems} />
          <p role="status">No tienes acceso a los datos completos de este apoderado.</p>
        </>
      ) : null}
      {data ? (
        <DetailFields
          items={[
            ...personItems(data.persona),
            ...commonItems,
            {
              label: "Miembro de comité",
              value: data.es_miembro_comite,
              icon: <FiCheckSquare />,
            },
            { label: "Rol de comité", value: data.rol_comite, icon: <FiBriefcase /> },
          ]}
        />
      ) : null}
    </article>
  );
}

function MedicalRecordPlaceholder() {
  return (
    <section
      id="ficha-medica"
      className={`home-card ${styles.section}`}
      tabIndex={-1}
      aria-labelledby="medical-record-title"
    >
      <SectionHeader id="medical-record-title" title="Ficha médica" icon={<FiActivity />} />
      <div className={styles.placeholder} role="status">
        <FiTool className={styles.placeholderIcon} aria-hidden="true" />
        <p>En construcción…</p>
        <span>Pronto podrás consultar antecedentes médicos y contactos de emergencia.</span>
      </div>
    </section>
  );
}

function RecentProgressions({
  beneficiarioId,
}: {
  beneficiarioId: number;
}) {
  const [page, setPage] = useState(1);
  const query = useProgresionesQuery(beneficiarioId, { page, page_size: 3 });
  const registros = query.data?.data ?? [];
  const meta = query.data?.meta;
  return (
    <section
      id="progresiones"
      className={`home-card ${styles.section}`}
      tabIndex={-1}
      aria-labelledby="recent-progressions-title"
    >
      <header className={progressionStyles.header}>
        <div>
          <p className="shell-panel-caption">Progresión scout</p>
          <h2 id="recent-progressions-title">Progresiones</h2>
        </div>
        <Link
          className={progressionStyles.addAction}
          to={`/app/personas/beneficiarios/${beneficiarioId}/progresiones/nuevo`}
          aria-label="Registrar progreso"
        >
          <FiPlus aria-hidden="true" />
        </Link>
      </header>
      {query.isLoading ? <p role="status">Cargando progresiones…</p> : null}
      {query.isError ? (
        <p role="alert">
          No fue posible cargar las progresiones.{" "}
          <button type="button" className={progressionStyles.retryAction} onClick={() => void query.refetch()}>
            Reintentar
          </button>
        </p>
      ) : null}
      {!query.isLoading && !query.isError && !registros.length ? (
        <p>No hay registros de progresión disponibles.</p>
      ) : null}
      {registros.length ? (
        <ul className={progressionStyles.list}>
          {registros.map((registro) => (
            <li key={registro.id}>
              <RecentProgressionRow beneficiarioId={beneficiarioId} registro={registro} />
            </li>
          ))}
        </ul>
      ) : null}
      {meta?.next || meta?.previous ? (
        <nav className={progressionStyles.pagination} aria-label="Paginación de progresiones">
          <button type="button" disabled={!meta.previous} onClick={() => setPage((current) => current - 1)}>
            <FiChevronLeft aria-hidden="true" /> Anterior
          </button>
          <span aria-live="polite">Página {page}</span>
          <button type="button" disabled={!meta.next} onClick={() => setPage((current) => current + 1)}>
            Siguiente <FiChevronRight aria-hidden="true" />
          </button>
        </nav>
      ) : null}
      <Link className="secondary-link" to={`/app/personas/beneficiarios/${beneficiarioId}/progresiones`}>
        Ver todos los registros
      </Link>
    </section>
  );
}

function RecentProgressionRow({
  beneficiarioId,
  registro,
}: {
  beneficiarioId: number;
  registro: RegistroProgresion;
}) {
  const date = formatProgressionDate(registro.fecha);
  return (
    <article className={progressionStyles.card}>
      <header className={progressionStyles.cardHeader}>
        <div className={progressionStyles.identity}>
          <h3>{progressionTypeLabels[registro.tipo]}</h3>
          <p>{date} · {registro.areas.map((area) => area.nombre).join(", ")}</p>
        </div>
        <Link
          className={progressionStyles.editAction}
          to={`/app/personas/beneficiarios/${beneficiarioId}/progresiones/${registro.id}/editar`}
          aria-label={`Editar ${progressionTypeLabels[registro.tipo]} del ${date}`}
        >
          <FiEdit2 aria-hidden="true" />
          <span>Editar</span>
        </Link>
      </header>
      {registro.ciclo_resumen ? <CicloAsociado ciclo={registro.ciclo_resumen} /> : null}
      <p className={progressionStyles.text}>{registro.texto}</p>
    </article>
  );
}

function formatProgressionDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", { dateStyle: "medium" }).format(
    new Date(`${value}T00:00:00`),
  );
}
