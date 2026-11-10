import { FiEdit2, FiPlus, FiUserPlus } from "react-icons/fi";
import { Link, useLocation, useParams } from "react-router-dom";

import { DetailView } from "../details/DetailView";
import {
  ProfileHeaderCard,
  type ProfileHeaderAction,
  type ProfileHeaderNavigationItem,
} from "../ui/ProfileHeaderCard";
import { BackLink } from "../ui/BackLink";
import { branchAppearances, getBranchAppearance } from "./branchAppearance";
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
type SectionId = typeof sectionIds[number];

function sectionFromHash(hash: string): SectionId {
  const section = hash.slice(1);
  return sectionIds.includes(section as SectionId) ? section as SectionId : "informacion";
}

export function UnidadDetailPage() {
  const id = Number(useParams().unidadId);
  const location = useLocation();
  const query = useUnidadDetailQuery(Number.isInteger(id) && id > 0 ? id : 0);
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const summary = query.data?.meta?.summary;
  const currentSection = sectionFromHash(location.hash);

  if (query.isLoading || query.error || !data) {
    return <DetailView title="Unidad" eyebrow="Ficha de unidad" backTo="/app/unidades"
      backLabel="unidades" items={[]} isLoading={query.isLoading} error={query.error as never}
      onRetry={() => void query.refetch()} />;
  }
  const appearance = getBranchAppearance(data.rama_nombre);
  const actions: ProfileHeaderAction[] = [
    ...(permissions?.can_edit === true ? [{ label: "Editar unidad", to: `/app/unidades/${data.id}/editar`, icon: <FiEdit2 /> }] : []),
    ...(permissions?.can_create_subgroup === true ? [{ label: "Nuevo subgrupo", to: `/app/unidades/${data.id}/subgrupos/nuevo`, icon: <FiPlus />, variant: "secondary" as const }] : []),
    ...(permissions?.can_manage_adult_assignments === true ? [{ label: "Asignar adulto", to: `/app/unidades/${data.id}/adultos/nuevo`, icon: <FiUserPlus />, variant: "secondary" as const }] : []),
  ];
  const focusSection = (section: SectionId) => () => {
    window.requestAnimationFrame(() => document.getElementById(section)?.focus());
  };
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Información", href: "#informacion", current: currentSection === "informacion" ? "location" : false, onClick: focusSection("informacion") },
    { id: "subgrupos", label: "Subgrupos", href: "#subgrupos", current: currentSection === "subgrupos" ? "location" : false, onClick: focusSection("subgrupos") },
    { id: "equipo-adulto", label: "Equipo adulto", href: "#equipo-adulto", current: currentSection === "equipo-adulto" ? "location" : false, onClick: focusSection("equipo-adulto") },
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
          ] : []} actions={actions} navigation={navigation} />
        <section id="informacion" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-information-title">
          <h2 id="unit-information-title">Información de la unidad</h2>
          <dl className={styles.details}>
            <div><dt>Grupo</dt><dd>{data.grupo_nombre}</dd></div>
            <div><dt>Rama</dt><dd>{data.rama_nombre}</dd></div>
            <div><dt>Composición</dt><dd>{data.tipo_composicion || "Según rama"}</dd></div>
            <div><dt>Estado</dt><dd>{data.estado}</dd></div>
            <div><dt>Cupo máximo</dt><dd>{data.cupo_maximo ?? "Sin límite"}</dd></div>
          </dl>
        </section>
        <UnitOperations unidadId={data.id} canManageMemberships={Boolean(permissions?.can_manage_memberships)} />
      </section>
    </>
  );
}

function UnitOperations({
  unidadId,
  canManageMemberships,
}: {
  unidadId: number;
  canManageMemberships: boolean;
}) {
  const subgroups = useSubgruposQuery({ unidad_id: unidadId });
  const adults = useAdultoRolesQuery({ unidad_id: unidadId });
  return (
    <>
      <section id="subgrupos" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-subgroups-title">
        <h2 id="unit-subgroups-title">Subgrupos</h2>
        {subgroups.isLoading ? <p role="status">Cargando subgrupos…</p> : null}
        {subgroups.isError ? <p role="alert">No fue posible cargar los subgrupos.</p> : null}
        {!subgroups.isLoading && !subgroups.isError && !subgroups.data?.data.length ? <p>No hay subgrupos registrados.</p> : null}
        {subgroups.data?.data.map((subgroup) => <SubgroupOperation key={subgroup.id}
          subgroupId={subgroup.id} unidadId={unidadId} canManageMemberships={canManageMemberships} />)}
      </section>
      <section id="equipo-adulto" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="unit-adults-title">
        <h2 id="unit-adults-title">Equipo adulto</h2>
        {adults.isLoading ? <p role="status">Cargando equipo adulto…</p> : null}
        {adults.isError ? <p role="alert">No fue posible cargar el equipo adulto.</p> : null}
        {!adults.isLoading && !adults.isError && !adults.data?.data.length ? <p>No hay adultos asignados.</p> : null}
        {adults.data?.data.map((assignment) => <AdultOperation key={assignment.id} assignmentId={assignment.id} />)}
      </section>
    </>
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
