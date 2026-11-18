import { FiCheckCircle, FiEdit2, FiFlag, FiGitBranch, FiLayers, FiPlus, FiSliders, FiUserPlus, FiUsers } from "react-icons/fi";
import { Link, useParams } from "react-router-dom";

import { DetailView } from "../details/DetailView";
import { useDetailSection } from "../details/useDetailSection";
import {
  ProfileHeaderCard,
  type ProfileHeaderAction,
  type ProfileHeaderNavigationItem,
} from "../ui/ProfileHeaderCard";
import { BackLink } from "../ui/BackLink";
import { branchAppearances, getBranchAppearance } from "./branchAppearance";
import { formatComposicion, formatCupo, formatEstado, getEstadoTone } from "./unitLabels";
import { useUnidadDetailQuery } from "./useUnidadesQuery";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
  useMiembroQuery,
  useMiembrosQuery,
  useSubgrupoQuery,
  useSubgruposQuery,
} from "./useStructuralQueries";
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
    ...(permissions?.can_edit === true ? [{ label: "Editar unidad", to: `/app/unidades/${data.id}/editar`, icon: <FiEdit2 /> }] : []),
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
        <BackLink to="/app/unidades" label="Volver a unidades" />
        <ProfileHeaderCard title={data.nombre} subtitle={appearance.branchName} headingAs="h1"
          coverSrc={appearance.coverSrc} coverFallbackSrc={branchAppearances.default.coverSrc}
          avatarSrc={appearance.avatarSrc} avatarAlt={appearance.avatarAlt}
          avatarFallbackSrc={branchAppearances.default.avatarSrc}
          avatarFallbackAlt={branchAppearances.default.avatarAlt}
          indicators={summary ? [
            { id: "beneficiarios", label: "Beneficiarios activos", value: summary.beneficiarios_activos },
            { id: "subgrupos", label: "Subgrupos", value: summary.subgrupos },
            { id: "adultos", label: "Equipo adulto", value: summary.adultos_asignados },
          ] : []} actions={actions} navigation={navigation}
        />
        {currentSection === "informacion" ? <section id="informacion" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-information-title">
          <header className={styles.infoHeader}>
            <span className={styles.infoHeaderIcon} aria-hidden="true"><FiSliders /></span>
            <h2 id="unit-information-title">Información de la unidad</h2>
          </header>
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
      </section>
    </>
  );
}

function SubgroupsSection({
  unidadId,
  canManageMemberships,
}: {
  unidadId: number;
  canManageMemberships: boolean;
}) {
  const subgroups = useSubgruposQuery({ unidad_id: unidadId });
  return (
      <section id="subgrupos" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-subgroups-title">
        <h2 id="unit-subgroups-title">Subgrupos</h2>
        {subgroups.isLoading ? <p role="status">Cargando subgrupos…</p> : null}
        {subgroups.isError ? <p role="alert">No fue posible cargar los subgrupos.</p> : null}
        {!subgroups.isLoading && !subgroups.isError && !subgroups.data?.data.length ? <p>No hay subgrupos registrados.</p> : null}
        {subgroups.data?.data.map((subgroup) => <SubgroupOperation key={subgroup.id}
          subgroupId={subgroup.id} unidadId={unidadId} canManageMemberships={canManageMemberships} />)}
      </section>
  );
}

function AdultTeamSection({ unidadId }: { unidadId: number }) {
  const adults = useAdultoRolesQuery({ unidad_id: unidadId });
  return (
      <section id="equipo-adulto" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-adults-title">
        <h2 id="unit-adults-title">Equipo adulto</h2>
        {adults.isLoading ? <p role="status">Cargando equipo adulto…</p> : null}
        {adults.isError ? <p role="alert">No fue posible cargar el equipo adulto.</p> : null}
        {!adults.isLoading && !adults.isError && !adults.data?.data.length ? <p>No hay adultos asignados.</p> : null}
        {adults.data?.data.map((assignment) => <AdultOperation key={assignment.id} assignmentId={assignment.id} />)}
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
  const members = useMiembrosQuery({ subgrupo_id: subgroupId });
  return (
    <article>
      <h4>{subgroup.data?.data.nombre ?? "Subgrupo"}</h4>
      {subgroup.data?.meta?.permissions?.can_assign_leader ? (
        <Link to={`/app/unidades/subgrupos/${subgroupId}/editar`}>
          Editar subgrupo
        </Link>
      ) : null}
      {canManageMemberships ? (
        <Link
          to={`/app/unidades/${unidadId}/subgrupos/${subgroupId}/miembros/nuevo`}
        >
          Agregar integrante
        </Link>
      ) : null}
      {members.data?.data.map((member) => (
        <MemberOperation key={member.id} memberId={member.id} />
      ))}
    </article>
  );
}
function MemberOperation({ memberId }: { memberId: number }) {
  const member = useMiembroQuery(memberId);
  return (
    <p>
      {member.data?.data.beneficiario_persona_nombre}
      {member.data?.meta?.permissions?.can_reassign ? (
        <Link to={`/app/unidades/miembros/${memberId}/reasignar`}>
          {" "}
          Reasignar
        </Link>
      ) : null}
    </p>
  );
}
function AdultOperation({ assignmentId }: { assignmentId: number }) {
  const assignment = useAdultoRolQuery(assignmentId);
  return (
    <p>
      {assignment.data?.data.adulto_persona_nombre}
      {assignment.data?.meta?.permissions?.can_edit_role ? (
        <Link to={`/app/unidades/adultos/${assignmentId}/editar`}>
          {" "}
          Editar rol
        </Link>
      ) : null}
    </p>
  );
}
