import {
  FiActivity,
  FiBriefcase,
  FiCalendar,
  FiCheckCircle,
  FiCheckSquare,
  FiKey,
  FiCreditCard,
  FiEdit2,
  FiFlag,
  FiGitBranch,
  FiGrid,
  FiInfo,
  FiMail,
  FiMapPin,
  FiPhone,
  FiTool,
  FiUser,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";
import { useContext } from "react";
import { Link, useParams } from "react-router-dom";
import {
  type AdultoDetail,
  type ApoderadoDetail,
  type ApoderadoBeneficiarioListItem,
  type BeneficiarioDetail,
  type RegistroProgresion,
} from "../../api/personasApi";
import type { DetailPermissions } from "../../api/types";
import { toApiError } from "../../api/errors";

import type { DetailItem } from "../../shared/details/DetailFields";
import { DetailFields } from "../../shared/details/DetailFields";
import { SectionHeader } from "../../shared/details/SectionHeader";
import { DetailState } from "../../shared/details/DetailState";
import { useDetailSection } from "../../shared/details/useDetailSection";
import { BackLink } from "../../shared/ui/BackLink";
import { PersonProfileHeaderCard } from "../../shared/ui/PersonProfileHeaderCard";
import type {
  ProfileHeaderAction,
  ProfileHeaderNavigationItem,
} from "../../shared/ui/ProfileHeaderCard";
import { useAuth } from "../auth/hooks/useAuth";
import { AuthContext } from "../auth/session/AuthContext";
import { ApoderadoBeneficiariosList } from "./ApoderadoBeneficiariosList";
import {
  useAdultoDetailQuery,
  useAdultoEdicionQuery,
  useApoderadoDetailQuery,
  useApoderadosBeneficiarioQuery,
  useBeneficiarioDetailQuery,
  usePersonaDetailQuery,
} from "./usePersonasQueries";
import { useAuthorizedPersonaCover, useAuthorizedPersonaPhoto } from "./common/hooks/useAuthorizedPersonaPhoto";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
} from "../unidades/useStructuralQueries";
import styles from "./PersonaDetailPage.module.css";
import { useSendAdultoInvitationMutation } from "./usePersonasMutations";
import { toast } from "react-toastify";

function idFromParam(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}
type PersonFields = {
  nombres?: string;
  nombre_social?: string | null;
  apellidos?: string;
  estado?: string;
  rut?: string;
  fecha_nacimiento?: string;
  sexo?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
};

function personName(person: Pick<PersonFields, "nombres" | "nombre_social" | "apellidos">) {
  return person.nombre_social?.trim() || [person.nombres, person.apellidos].filter(Boolean).join(" ");
}

function personItems(person: PersonFields): DetailItem[] {
  const estado = person.estado === "PENDIENTE_CONFIRMACION"
    ? "Pendiente de confirmación"
    : person.estado === "ACTIVO"
      ? "Activo"
      : person.estado === "INACTIVO"
        ? "Inactivo"
        : person.estado;
  return [
    { label: "Nombre", value: personName(person), icon: <FiUser /> },
    { label: "Estado", value: estado, icon: <FiCheckCircle /> },
    { label: "RUT", value: person.rut, icon: <FiCreditCard /> },
    {
      label: "Nacimiento",
      value: person.fecha_nacimiento,
      icon: <FiCalendar />,
    },
    { label: "Sexo", value: person.sexo, icon: <FiUsers /> },
    { label: "Dirección", value: person.direccion, icon: <FiMapPin /> },
    { label: "Teléfono", value: person.telefono, icon: <FiPhone /> },
    { label: "Correo", value: person.email, icon: <FiMail /> },
  ];
}

const informationSection = ["informacion"] as const;
const adultSections = ["informacion", "asignaciones"] as const;
const apoderadoSections = ["informacion", "beneficiarios"] as const;
const beneficiaryBaseSections = ["informacion", "apoderado", "ficha-medica"] as const;
const beneficiaryProgressionSection = "progresiones" as const;
type BeneficiarySection =
  | (typeof beneficiaryBaseSections)[number]
  | typeof beneficiaryProgressionSection;

export function PersonaDetailPage({
  own = false,
  forcedId,
}: {
  own?: boolean;
  forcedId?: number | null;
}) {
  const { personaId } = useParams();
  const id = forcedId ?? idFromParam(personaId);
  const query = usePersonaDetailQuery(id);
  const data = query.data?.data;
  if (query.isLoading || query.error || !data)
    return (
      <DetailState
        title="la ficha"
        isLoading={query.isLoading}
        error={query.error as never}
        onRetry={() => void query.refetch()}
      />
    );
  const permissions = query.data?.meta?.permissions;
  return (
    <PersonInformationLayout
      name={personName(data) || "Persona"}
      role={own ? "Mi perfil" : "Ficha personal"}
      sectionTitle={own ? "Mi información" : "Información personal"}
      data={data}
      permissions={permissions}
      backTo={own ? "/app" : "/app/personas"}
      backLabel={own ? "inicio" : "personas"}
      actions={[
        ...(permissions?.can_edit
          ? [
              {
                label: "Editar persona",
                to: own
                  ? "/app/perfil/editar"
                  : `/app/personas/${data.id}/editar`,
                icon: <FiEdit2 />,
              },
            ]
          : []),
        ...(own ? [{ label: "Cambiar contraseña", to: "/app/perfil/cambiar-contrasena", icon: <FiKey />, variant: "secondary" as const }] : []),
      ]}
      items={personItems(data)}
    />
  );
}

export function OwnPersonaPage() {
  const { user } = useAuth();
  if (!user?.persona_id)
    return (
      <section
        className="home-feed detail-page"
        aria-labelledby="account-title"
      >
        <BackLink to="/app" label="Volver a inicio" />
        <article className="home-card detail-card">
          <p className="shell-panel-caption">Cuenta</p>
          <h1 id="account-title">Mi perfil</h1>
          <p>Tu cuenta no tiene una persona asociada.</p>
        </article>
      </section>
    );
  return <PersonaDetailPage own forcedId={user.persona_id} />;
}

export function AdultoDetailPage() {
  const { adultoId } = useParams();
  const id = idFromParam(adultoId);
  const query = useAdultoDetailQuery(id);
  // The composed endpoint is the authority for granular edit capabilities.
  // A failed optional capability lookup must not hide certificate actions from
  // an otherwise readable adult detail.
  const edition = useAdultoEdicionQuery(id);
  const data = query.data?.data;
  const person = data?.persona;
  const permissions = {
    ...query.data?.meta?.permissions,
    ...edition.data?.meta?.permissions,
  };
  if (query.isLoading || query.error || !data || !person)
    return (
      <DetailState
        title="la ficha de adulto"
        isLoading={query.isLoading}
        error={query.error as never}
        onRetry={() => void query.refetch()}
      />
    );
  return <AdultDetailLayout data={data} permissions={permissions} />;
}

function AdultDetailLayout({
  data,
  permissions,
}: {
  data: AdultoDetail;
  permissions?: DetailPermissions;
}) {
  const section = useDetailSection(adultSections, "informacion", {
    ready: true,
  });
  const name = personName(data.persona) || "Adulto";
  const invitation = useSendAdultoInvitationMutation(data.id);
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
    ...(permissions?.can_edit_identity ||
    permissions?.can_edit_contact ||
    permissions?.can_replace_photo ||
     permissions?.can_edit_role ||
     permissions?.can_manage_adult_assignments ||
     permissions?.can_edit_persona ||
     permissions?.can_edit
      ? [
          {
            label: "Editar persona",
            to: "editar",
            icon: <FiEdit2 />,
          },
        ]
      : []),
    ...(permissions?.can_renew_certificate
      ? [
          {
            label: data.certificado_vigencia_hasta ? "Renovar certificado" : "Cargar certificado",
            to: "certificado",
            variant: "secondary" as const,
          },
        ]
      : []),
  ];
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Información", ...section.link("informacion") },
    {
      id: "asignaciones",
      label: "Asignaciones",
      ...section.link("asignaciones"),
    },
  ];
  return (
    <section
      className={`home-feed ${styles.page}`}
      aria-label={`Ficha de ${name}`}
    >
      <BackLink to="/app/personas/adultos" label="Volver a adultos" />
      <PersonProfileHeaderCard
        name={name}
        role="Adulto"
        headingAs="h1"
        coverSrc={coverSrc}
        coverFallbackSrc="/images/login-bg.jpg"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
        navigation={navigation}
        invitation={permissions?.can_send_invitation ? {
          canSend: true,
          isPending: invitation.isPending,
          onSend: async () => {
            try {
              const result = await invitation.mutateAsync();
              if (result.data.delivery_status === "ENVIADA") {
                toast.success("Invitación enviada.");
              } else {
                toast.warning("La invitación quedó registrada, pero el correo no pudo confirmarse como entregado.");
              }
            } catch (error) {
              toast.error(toApiError(error).error.message);
              throw error;
            }
          },
        } : undefined}
      />
      {section.current === "informacion" ? (
        <section
          id="informacion"
          className={`home-card ${styles.section}`}
          tabIndex={-1}
          aria-labelledby="adult-information-title"
        >
          <SectionHeader
            id="adult-information-title"
            title="Información del adulto"
            icon={<FiInfo />}
          />
          <DetailFields
            items={[
              ...personItems(data.persona),
              {
                label: "Rol",
                 value: data.rol_principal,
                icon: <FiUserCheck />,
              },
              {
                label: "Certificado",
                value: data.certificado_vigente
                  ? "Vigente"
                  : data.certificado_vigencia_hasta
                    ? "Vencido"
                    : "Pendiente",
                icon: <FiCheckSquare />,
              },
            ]}
          />
        </section>
      ) : null}
      {section.current === "asignaciones" ? (
        <AdultAssignments adultoId={data.id} section />
      ) : null}
    </section>
  );
}

/**
 * The API filters assignments by `adulto_id` inside the actor's authorized
 * scope, so no client-side filtering (and no extra adult data) is involved.
 * Per-assignment metadata remains the source of truth for edit links.
 */
function AdultAssignments({
  adultoId,
  section = false,
}: {
  adultoId: number;
  section?: boolean;
}) {
  const assignments = useAdultoRolesQuery({ adulto_id: adultoId });
  const items = assignments.data?.data ?? [];
  return (
    <section
      id={section ? "asignaciones" : undefined}
      className={`home-card ${styles.section}`}
      tabIndex={section ? -1 : undefined}
      aria-labelledby="adult-assignments-title"
    >
      <SectionHeader
        id="adult-assignments-title"
        title="Asignaciones de unidad"
        icon={<FiUsers />}
      />
      {assignments.isLoading ? (
        <p role="status">Cargando asignaciones…</p>
      ) : null}
      {assignments.isError ? (
        <p role="alert">No fue posible cargar las asignaciones.</p>
      ) : null}
      {!assignments.isLoading && !assignments.isError && !items.length ? (
        <p>No hay asignaciones visibles.</p>
      ) : null}
      {items.length ? (
        <div className={styles.assignmentList}>
          {items.map((assignment) => (
            <AdultAssignment
              key={assignment.id}
              assignmentId={assignment.id}
              unidad={assignment.unidad_nombre}
              rol={assignment.rol}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function AdultAssignment({
  assignmentId,
  unidad,
  rol,
}: {
  assignmentId: number;
  unidad: string;
  rol: string;
}) {
  const assignment = useAdultoRolQuery(assignmentId);
  const canEditRole = assignment.data?.meta?.permissions?.can_edit_role;
  return (
    <article className={styles.assignmentCard}>
      <div className={styles.assignmentHeader}>
        <span className={styles.assignmentIcon} aria-hidden="true">
          <FiMapPin />
        </span>
        <div className={styles.assignmentIdentity}>
          <h3 className={styles.assignmentTitle}>{unidad}</h3>
          <p className={styles.assignmentRole}>
            <FiBriefcase aria-hidden="true" />
            <span className={styles.assignmentRoleLabel}>Cargo</span>
            <span className={styles.assignmentRoleValue}>{rol}</span>
          </p>
        </div>
      </div>
      {canEditRole ? (
        <Link
          className={`secondary-link ${styles.assignmentAction}`}
          to={`/app/unidades/adultos/${assignmentId}/editar`}
        >
          <FiEdit2 aria-hidden="true" />
          Editar cargo
        </Link>
      ) : null}
    </article>
  );
}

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
      backTo={isGuardianOnly ? "/app" : "/app/personas/beneficiarios"}
      backLabel={isGuardianOnly ? "inicio" : "beneficiarios"}
    />
  );
}

function BeneficiarioDetailLayout({
  data,
  permissions,
  backTo,
  backLabel,
}: {
  data: BeneficiarioDetail;
  permissions?: DetailPermissions;
  backTo: string;
  backLabel: string;
}) {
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
            label: "Editar beneficiario",
            to: `/app/personas/beneficiarios/${data.id}/editar`,
            icon: <FiEdit2 />,
          },
        ]
      : []),
    ...(permissions?.can_reassign_unit
      ? [
          {
            label: "Asignar unidad",
            to: `/app/personas/beneficiarios/${data.id}/asignacion`,
            icon: <FiMapPin />,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(permissions?.can_add_apoderado
      ? [
          {
            label: "Nuevo apoderado",
            to: `/app/personas/beneficiarios/${data.id}/apoderados/nuevo`,
            icon: <FiUserPlus />,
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
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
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
          registros={data.registros_progresion_recientes ?? []}
        />
      ) : null}
      {section.current === "apoderado" ? (
        <BeneficiarioApoderados beneficiarioId={data.id} />
      ) : null}
      {section.current === "ficha-medica" ? <MedicalRecordPlaceholder /> : null}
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
  registros,
}: {
  beneficiarioId: number;
  registros: RegistroProgresion[];
}) {
  const typeLabels = {
    INICIO_CICLO: "Inicio de ciclo",
    DURANTE_CICLO: "Durante el ciclo",
    FINAL_CICLO: "Final de ciclo",
  };
  return (
    <section
      id="progresiones"
      className={`home-card ${styles.section}`}
      tabIndex={-1}
      aria-labelledby="recent-progressions-title"
    >
      <p className="shell-panel-caption">Progresión scout</p>
      <h2 id="recent-progressions-title">Progresiones recientes</h2>
      {registros.length ? (
        <ul className="progress-list">
          {registros.map((registro) => (
            <li key={registro.id}>
              <strong>{typeLabels[registro.tipo]}</strong>
              <span>
                {registro.fecha} ·{" "}
                {registro.areas.map((area) => area.nombre).join(", ")}
              </span>
              <p>{registro.texto}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p>No hay registros de progresión disponibles.</p>
      )}
      <Link
        className="secondary-link"
        to={`/app/personas/beneficiarios/${beneficiarioId}/progresiones`}
      >
        Ver todos los registros
      </Link>
    </section>
  );
}

function PersonInformationLayout({
  name,
  role,
  sectionTitle,
  data,
  permissions,
  backTo,
  backLabel,
  actions,
  items,
}: {
  name: string;
  role: string;
  sectionTitle: string;
  data: PersonFields & {
    id: number;
    foto_disponible?: boolean;
    portada_disponible?: boolean;
    updated_at?: string;
    vinculaciones?: Array<{
      grupo: string;
      rama: string;
      rol: string;
      unidad: string;
      cargo: string | null;
    }> | null;
  };
  permissions?: DetailPermissions;
  backTo: string;
  backLabel: string;
  actions: ProfileHeaderAction[];
  items: DetailItem[];
}) {
  const section = useDetailSection(informationSection, "informacion", {
    ready: true,
  });
  const photoSrc = useAuthorizedPersonaPhoto({
    personaId: data.id,
    available: data.foto_disponible,
    canDownload: permissions?.can_download_photo,
    version: data.updated_at,
  });
  const coverSrc = useAuthorizedPersonaCover({
    personaId: data.id,
    available: data.portada_disponible,
    canDownload: permissions?.can_download_portada,
    version: data.updated_at,
  });
  return (
    <section
      className={`home-feed ${styles.page}`}
      aria-label={`Ficha de ${name}`}
    >
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
      <PersonProfileHeaderCard
        name={name}
        role={role}
        headingAs="h1"
        coverSrc={coverSrc}
        coverFallbackSrc="/images/login-bg.jpg"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
      />
      {section.current === "informacion" ? (
        <section
          id="informacion"
          className={`home-card ${styles.section}`}
          tabIndex={-1}
          aria-labelledby="person-information-title"
        >
          <SectionHeader
            id="person-information-title"
            title={sectionTitle}
            icon={<FiInfo />}
          />
          <DetailFields items={items} />
          {data.vinculaciones?.length ? (
            <>
              <SectionHeader id="person-membership-title" title="Mi vinculación scout" icon={<FiBriefcase />} />
              {data.vinculaciones.map((vinculacion, index) => (
                <DetailFields key={`${vinculacion.unidad}-${index}`} items={[
                  { label: "Grupo", value: vinculacion.grupo, icon: <FiFlag /> },
                  { label: "Rama", value: vinculacion.rama, icon: <FiGitBranch /> },
                  { label: "Rol", value: vinculacion.rol, icon: <FiUserCheck /> },
                  { label: "Unidad", value: vinculacion.unidad, icon: <FiGrid /> },
                  { label: "Cargo en la unidad", value: vinculacion.cargo, icon: <FiBriefcase /> },
                ]} />
              ))}
            </>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}

export function ApoderadoDetailPage() {
  const { apoderadoId } = useParams();
  const query = useApoderadoDetailQuery(idFromParam(apoderadoId));
  const data = query.data?.data;
  const person = data?.persona;
  if (query.isLoading || query.error || !data || !person)
    return (
      <DetailState
        title="la ficha de apoderado"
        isLoading={query.isLoading}
        error={query.error as never}
        onRetry={() => void query.refetch()}
      />
    );
  const permissions = query.data?.meta?.permissions;
  return <ApoderadoDetailLayout data={data} permissions={permissions} />;
}

function ApoderadoDetailLayout({
  data,
  permissions,
}: {
  data: ApoderadoDetail;
  permissions?: DetailPermissions;
}) {
  const section = useDetailSection(apoderadoSections, "informacion", { ready: true });
  const name = personName(data.persona) || "Apoderado";
  const photoSrc = useAuthorizedPersonaPhoto({
    personaId: data.persona.id,
    available: data.persona.foto_disponible,
    canDownload: permissions?.can_download_photo,
    version: data.persona.updated_at,
  });
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Información del apoderado", ...section.link("informacion") },
    { id: "beneficiarios", label: "Beneficiarios", ...section.link("beneficiarios") },
  ];
  const actions: ProfileHeaderAction[] = [
    ...(permissions?.can_edit
      ? [{ label: "Editar apoderado", to: `/app/personas/apoderados/${data.id}/editar`, icon: <FiEdit2 /> }]
      : []),
    ...(permissions?.can_manage_beneficiaries
      ? [
          {
            label: "Editar beneficiarios",
            to: `/app/personas/apoderados/${data.id}/beneficiarios`,
            icon: <FiUsers />,
            variant: "secondary" as const,
          },
        ]
      : []),
  ];
  return (
    <section className={`home-feed ${styles.page}`} aria-label={`Ficha de ${name}`}>
      <BackLink to="/app/personas/apoderados" label="Volver a apoderados" />
      <PersonProfileHeaderCard
        name={name}
        role="Apoderado"
        headingAs="h1"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
        navigation={navigation}
      />
      {section.current === "informacion" ? (
        <section id="informacion" className={`home-card ${styles.section}`} tabIndex={-1} aria-labelledby="guardian-information-title">
          <SectionHeader id="guardian-information-title" title="Información del apoderado" icon={<FiInfo />} />
          <DetailFields items={[
            ...personItems(data.persona),
            { label: "Miembro de comité", value: data.es_miembro_comite, icon: <FiCheckSquare /> },
            { label: "Rol de comité", value: data.rol_comite, icon: <FiBriefcase /> },
          ]} />
        </section>
      ) : null}
      {section.current === "beneficiarios" ? <ApoderadoBeneficiariosList apoderadoId={data.id} /> : null}
    </section>
  );
}
