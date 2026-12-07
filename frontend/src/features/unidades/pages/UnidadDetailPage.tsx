import { useState, type ReactNode } from "react";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiEdit2,
  FiFlag,
  FiGitBranch,
  FiGrid,
  FiInbox,
  FiLayers,
  FiLoader,
  FiPlus,
  FiRepeat,
  FiSliders,
  FiStar,
  FiUser,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";
import { Link, useParams } from "react-router-dom";

import { DetailView } from "../../../shared/details/DetailView";
import { useDetailSection } from "../../../shared/details/useDetailSection";
import {
  ProfileHeaderCard,
  type ProfileHeaderAction,
  type ProfileHeaderNavigationItem,
} from "../../../shared/ui/ProfileHeaderCard";
import { BackLink } from "../../../shared/ui/BackLink";
import { branchAppearances, getBranchAppearance } from "../branchAppearance";
import {
  formatComposicion,
  formatCupo,
  formatEstado,
  formatRolUnidad,
  getEstadoTone,
} from "../unitLabels";
import { useUnidadDetailQuery } from "../hooks/useUnidadesQuery";
import { useAuthorizedUnidadImage } from "../hooks/useAuthorizedUnidadImage";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
  useMiembroQuery,
  useMiembrosQuery,
  useSubgrupoQuery,
  useSubgruposQuery,
} from "../hooks/useStructuralQueries";
import styles from "./UnidadDetailPage.module.css";

const sectionIds = ["informacion", "subgrupos", "equipo-adulto"] as const;

export function UnidadDetailPage() {
  const id = Number(useParams().unidadId);
  const query = useUnidadDetailQuery(Number.isInteger(id) && id > 0 ? id : 0);
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const summary = query.data?.meta?.summary;
  const section = useDetailSection(sectionIds, "informacion", { ready: Boolean(data) });
  const currentSection = section.current;
  const logoSrc = useAuthorizedUnidadImage({
    unidadId: data?.id,
    field: "logo",
    available: data?.logo_disponible,
    version: data?.updated_at,
  });
  const coverSrc = useAuthorizedUnidadImage({
    unidadId: data?.id,
    field: "portada",
    available: data?.portada_disponible,
    version: data?.updated_at,
  });

  if (query.isLoading || query.error || !data) {
    return <DetailView title="Unidad" eyebrow="Ficha de unidad" backTo="/app/unidades"
      backLabel="unidades" items={[]} isLoading={query.isLoading} error={query.error as never}
      onRetry={() => void query.refetch()} />;
  }
  const appearance = getBranchAppearance(data.rama_nombre);
  const estadoTone = getEstadoTone(data.estado);
  const statusClass =
    estadoTone === "inactiva"
      ? styles.statusInactiva
      : estadoTone === "neutral"
        ? styles.statusNeutral
        : styles.statusActiva;
  const actions: ProfileHeaderAction[] = [
    ...(permissions?.can_edit === true || permissions?.can_manage_branding === true ? [{ label: permissions?.can_edit ? "Editar unidad" : "Editar imágenes", to: `/app/unidades/${data.id}/editar`, icon: <FiEdit2 /> }] : []),
    ...(permissions?.can_create_subgroup === true ? [{ label: "Nuevo subgrupo", to: `/app/unidades/${data.id}/subgrupos/nuevo`, icon: <FiPlus />, variant: "secondary" as const }] : []),
    ...(permissions?.can_manage_adult_assignments === true ? [{ label: "Asignar adulto", to: `/app/unidades/${data.id}/adultos/nuevo`, icon: <FiUserPlus />, variant: "secondary" as const }] : []),
  ];
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Información", ...section.link("informacion") },
    { id: "subgrupos", label: "Subgrupos", ...section.link("subgrupos") },
    { id: "equipo-adulto", label: "Equipo adulto", ...section.link("equipo-adulto") },
  ];
  return (
    <>
      <section className={styles.page} aria-label="Ficha de unidad">
        <ProfileHeaderCard title={data.nombre} subtitle={appearance.branchName} headingAs="h1"
          coverSrc={coverSrc} coverFallbackSrc={appearance.coverSrc || branchAppearances.default.coverSrc}
          avatarSrc={logoSrc} avatarAlt={appearance.avatarAlt}
          avatarFallbackSrc={appearance.avatarSrc || branchAppearances.default.avatarSrc}
          avatarFallbackAlt={appearance.avatarAlt || branchAppearances.default.avatarAlt}
          indicators={summary ? [
            { id: "beneficiarios", label: "Beneficiarios activos", value: summary.beneficiarios_activos },
            { id: "subgrupos", label: "Subgrupos", value: summary.subgrupos },
            { id: "adultos", label: "Equipo adulto", value: summary.adultos_asignados },
          ] : []} actions={actions} navigation={navigation}
        />
        {currentSection === "informacion" ? <section id="informacion" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-information-title">
          <SectionHeader id="unit-information-title" title="Información de la unidad" icon={<FiSliders />} />
          <dl className={styles.infoList}>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true"><FiFlag /></span>
                <span>Grupo</span>
              </dt>
              <dd className={styles.infoValue}>{data.grupo_nombre}</dd>
            </div>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true"><FiGitBranch /></span>
                <span>Rama</span>
              </dt>
              <dd className={styles.infoValue}>{data.rama_nombre}</dd>
            </div>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true"><FiLayers /></span>
                <span>Composición</span>
              </dt>
              <dd className={styles.infoValue}>{formatComposicion(data.tipo_composicion)}</dd>
            </div>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true"><FiCheckCircle /></span>
                <span>Estado</span>
              </dt>
              <dd className={styles.infoValue}>
                <span className={`${styles.statusBadge} ${statusClass}`}>
                  <span className={styles.statusDot} aria-hidden="true" />
                  {formatEstado(data.estado)}
                </span>
              </dd>
            </div>
            <div className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <span className={styles.infoIcon} aria-hidden="true"><FiUsers /></span>
                <span>Cupo máximo</span>
              </dt>
              <dd className={styles.infoValue}>{formatCupo(data.cupo_maximo)}</dd>
            </div>
          </dl>
        </section> : null}
        {currentSection === "subgrupos" ? <SubgroupsSection unidadId={data.id} canManageMemberships={Boolean(permissions?.can_manage_memberships)} /> : null}
        {currentSection === "equipo-adulto" ? <AdultTeamSection unidadId={data.id} /> : null}

        <BackLink to="/app/unidades" label="Volver a unidades" />
      </section>
    </>
  );
}

function SectionHeader({
  id,
  title,
  icon,
}: {
  id: string;
  title: string;
  icon: ReactNode;
}) {
  return (
    <header className={styles.sectionHeader}>
      <span className={styles.sectionHeaderIcon} aria-hidden="true">{icon}</span>
      <h2 id={id}>{title}</h2>
    </header>
  );
}

function SectionLoading({ children }: { children: ReactNode }) {
  return (
    <p role="status" className={styles.stateRow}>
      <FiLoader className={`${styles.stateIcon} ${styles.spin}`} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function SectionError({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div role="alert" className={styles.stateRow}>
      <FiAlertCircle className={styles.stateIcon} aria-hidden="true" />
      <span>{children}</span>
      <button
        type="button"
        className={`${styles.rowAction} ${styles.rowActionSecondary}`}
        onClick={onRetry}
      >
        Reintentar
      </button>
    </div>
  );
}

function SectionEmpty({ children }: { children: ReactNode }) {
  return (
    <p className={styles.emptyState}>
      <FiInbox className={styles.emptyIcon} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function SubgroupsSection({
  unidadId,
  canManageMemberships,
}: {
  unidadId: number;
  canManageMemberships: boolean;
}) {
  const [page, setPage] = useState(1);
  const subgroups = useSubgruposQuery({ unidad_id: unidadId, page });
  const list = subgroups.data?.data ?? [];
  return (
    <section id="subgrupos" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-subgroups-title">
      <SectionHeader id="unit-subgroups-title" title="Subgrupos" icon={<FiGrid />} />
      {subgroups.isLoading ? <SectionLoading>Cargando subgrupos…</SectionLoading> : null}
      {subgroups.isError ? (
        <SectionError onRetry={() => void subgroups.refetch()}>
          No fue posible cargar los subgrupos.
        </SectionError>
      ) : null}
      {!subgroups.isLoading && !subgroups.isError && !list.length ? (
        <SectionEmpty>No hay subgrupos registrados.</SectionEmpty>
      ) : null}
      {list.length ? (
        <ul className={styles.operationList}>
          {list.map((subgroup) => (
            <li key={subgroup.id}>
              <SubgroupOperation
                subgroupId={subgroup.id}
                unidadId={unidadId}
                canManageMemberships={canManageMemberships}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <SectionPagination meta={subgroups.data?.meta} page={page} onPageChange={setPage} label="subgrupos" />
    </section>
  );
}

function AdultTeamSection({ unidadId }: { unidadId: number }) {
  const [page, setPage] = useState(1);
  const adults = useAdultoRolesQuery({ unidad_id: unidadId, page });
  const list = adults.data?.data ?? [];
  return (
    <section id="equipo-adulto" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-adults-title">
      <SectionHeader id="unit-adults-title" title="Equipo adulto" icon={<FiUserCheck />} />
      {adults.isLoading ? <SectionLoading>Cargando equipo adulto…</SectionLoading> : null}
      {adults.isError ? (
        <SectionError onRetry={() => void adults.refetch()}>
          No fue posible cargar el equipo adulto.
        </SectionError>
      ) : null}
      {!adults.isLoading && !adults.isError && !list.length ? (
        <SectionEmpty>No hay adultos asignados.</SectionEmpty>
      ) : null}
      {list.length ? (
        <ul className={styles.operationList}>
          {list.map((assignment) => (
            <li key={assignment.id}>
              <AdultOperation
                assignmentId={assignment.id}
                name={assignment.adulto_persona_nombre}
                rol={assignment.rol}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <SectionPagination meta={adults.data?.meta} page={page} onPageChange={setPage} label="equipo adulto" />
    </section>
  );
}

function SubgroupOperation({
  subgroupId,
  unidadId,
  canManageMemberships,
}: {
  subgroupId: number;
  unidadId: number;
  canManageMemberships: boolean;
}) {
  const subgroup = useSubgrupoQuery(subgroupId);
  const [page, setPage] = useState(1);
  const members = useMiembrosQuery({ subgrupo_id: subgroupId, page });
  const memberList = members.data?.data ?? [];
  const memberCount = members.isSuccess ? memberList.length : undefined;
  const canEditSubgroup = subgroup.data?.meta?.permissions?.can_edit === true;
  return (
    <article className={styles.operationCard}>
      <header className={styles.operationHeader}>
        <span className={styles.operationChip} aria-hidden="true"><FiUsers /></span>
        <div className={styles.operationIdentity}>
          <h3 className={styles.operationTitle}>{subgroup.data?.data.nombre ?? "Subgrupo"}</h3>
          {memberCount !== undefined ? (
            <p className={styles.operationMeta}>
              {memberCount} {memberCount === 1 ? "integrante" : "integrantes"}
            </p>
          ) : null}
        </div>
        {canEditSubgroup || canManageMemberships ? (
          <div className={styles.operationActions}>
            {canEditSubgroup ? (
              <Link
                className={`${styles.rowAction} ${styles.rowActionTertiary}`}
                to={`/app/unidades/subgrupos/${subgroupId}/editar`}
              >
                <FiEdit2 aria-hidden="true" /> Editar subgrupo
              </Link>
            ) : null}
            {canManageMemberships ? (
              <Link
                className={`${styles.rowAction} ${styles.rowActionSecondary}`}
                to={`/app/unidades/${unidadId}/subgrupos/${subgroupId}/miembros/nuevo`}
              >
                <FiUserPlus aria-hidden="true" /> Agregar integrante
              </Link>
            ) : null}
          </div>
        ) : null}
      </header>
      {members.isLoading ? (
        <p role="status" className={styles.memberState}>
          <FiLoader className={`${styles.memberStateIcon} ${styles.spin}`} aria-hidden="true" />
          Cargando integrantes…
        </p>
      ) : null}
      {members.isError ? (
        <div role="alert" className={styles.memberState}>
          <FiAlertCircle className={styles.memberStateIcon} aria-hidden="true" />
          <span>No fue posible cargar los integrantes.</span>
          <button
            type="button"
            className={`${styles.rowAction} ${styles.rowActionTertiary}`}
            onClick={() => void members.refetch()}
          >
            Reintentar
          </button>
        </div>
      ) : null}
      {!members.isLoading && !members.isError && !memberList.length ? (
        <p className={styles.memberEmpty}>Aún no hay integrantes en este subgrupo.</p>
      ) : null}
      {memberList.length ? (
        <ul className={styles.memberList}>
          {memberList.map((member) => (
            <li key={member.id}>
              <MemberOperation
                memberId={member.id}
                beneficiarioId={member.beneficiario}
                canViewBeneficiario={canManageMemberships}
                isLeader={member.beneficiario === subgroup.data?.data.lider_juvenil}
                name={member.beneficiario_persona_nombre}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <SectionPagination meta={members.data?.meta} page={page} onPageChange={setPage} label={`integrantes de ${subgroup.data?.data.nombre ?? "subgrupo"}`} />
    </article>
  );
}

function SectionPagination({
  meta,
  page,
  onPageChange,
  label,
}: {
  meta?: { next?: string | null; previous?: string | null };
  page: number;
  onPageChange: (page: number) => void;
  label: string;
}) {
  if (!meta?.next && !meta?.previous) return null;
  return (
    <nav className={styles.operationActions} aria-label={`Paginación de ${label}`}>
      <button
        type="button"
        className={`${styles.rowAction} ${styles.rowActionTertiary}`}
        disabled={!meta.previous}
        onClick={() => onPageChange(page - 1)}
      >
        Anterior
      </button>
      <span>Página {page}</span>
      <button
        type="button"
        className={`${styles.rowAction} ${styles.rowActionTertiary}`}
        disabled={!meta.next}
        onClick={() => onPageChange(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}

function MemberOperation({
  memberId,
  beneficiarioId,
  canViewBeneficiario,
  isLeader,
  name,
}: {
  memberId: number;
  beneficiarioId: number;
  canViewBeneficiario: boolean;
  isLeader: boolean;
  name: string;
}) {
  const member = useMiembroQuery(memberId);
  return (
    <div className={styles.memberRow}>
      <span className={styles.memberChip} aria-hidden="true"><FiUser /></span>
      <div className={styles.memberIdentity}>
        {canViewBeneficiario ? (
          <Link className={styles.memberName} to={`/app/personas/beneficiarios/${beneficiarioId}`}>
            {name}
          </Link>
        ) : (
          <span className={styles.memberName}>{name}</span>
        )}
        {isLeader ? (
          <span className={styles.leaderBadge}>
            <FiStar aria-hidden="true" /> Líder
          </span>
        ) : null}
      </div>
      {member.data?.meta?.permissions?.can_reassign ? (
        <Link
          className={`${styles.rowAction} ${styles.rowActionTertiary}`}
          to={`/app/unidades/miembros/${memberId}/reasignar`}
        >
          <FiRepeat aria-hidden="true" /> Reasignar
        </Link>
      ) : null}
    </div>
  );
}

function AdultOperation({
  assignmentId,
  name,
  rol,
}: {
  assignmentId: number;
  name: string;
  rol: string;
}) {
  const assignment = useAdultoRolQuery(assignmentId);
  return (
    <article className={styles.operationCard}>
      <div className={styles.memberRow}>
        <span className={styles.memberChip} aria-hidden="true"><FiUser /></span>
        <div className={styles.memberIdentity}>
          <h3 className={styles.operationTitle}>{name}</h3>
          <span className={styles.rolePill}>
            <span className={styles.roleDot} aria-hidden="true" />
            {formatRolUnidad(rol)}
          </span>
        </div>
        {assignment.data?.meta?.permissions?.can_edit_role ? (
          <Link
            className={`${styles.rowAction} ${styles.rowActionTertiary}`}
            to={`/app/unidades/adultos/${assignmentId}/editar`}
          >
            <FiEdit2 aria-hidden="true" /> Editar rol
          </Link>
        ) : null}
      </div>
    </article>
  );
}
