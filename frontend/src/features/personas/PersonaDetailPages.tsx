import {
  FiBriefcase,
  FiCalendar,
  FiCheckCircle,
  FiCheckSquare,
  FiCreditCard,
  FiEdit2,
  FiFlag,
  FiGitBranch,
  FiGrid,
  FiInfo,
  FiMail,
  FiMapPin,
  FiPhone,
  FiUser,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";
import { useContext } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  downloadPrivateCertificate,
  type AdultoDetail,
  type BeneficiarioDetail,
  type RegistroProgresion,
} from "../../api/personasApi";
import type { DetailPermissions } from "../../api/types";

import type { DetailItem } from "../details/DetailFields";
import { DetailFields } from "../details/DetailFields";
import { SectionHeader } from "../details/SectionHeader";
import { DetailState } from "../details/DetailState";
import { useDetailSection } from "../details/useDetailSection";
import { BackLink } from "../ui/BackLink";
import { PersonProfileHeaderCard } from "../ui/PersonProfileHeaderCard";
import type {
  ProfileHeaderAction,
  ProfileHeaderNavigationItem,
} from "../ui/ProfileHeaderCard";
import { useAuth } from "../auth/useAuth";
import { AuthContext } from "../auth/AuthContext";
import {
  useAdultoDetailQuery,
  useApoderadoDetailQuery,
  useBeneficiarioDetailQuery,
  usePersonaDetailQuery,
} from "./usePersonasQueries";
import { useAuthorizedPersonaPhoto } from "./useAuthorizedPersonaPhoto";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
} from "../unidades/useStructuralQueries";
import styles from "./PersonaDetailPage.module.css";

function idFromParam(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}
type PersonFields = {
  nombres?: string;
  apellidos?: string;
  estado?: string;
  rut?: string;
  fecha_nacimiento?: string;
  sexo?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
};

function personName(person: Pick<PersonFields, "nombres" | "apellidos">) {
  return [person.nombres, person.apellidos].filter(Boolean).join(" ");
}

function personItems(person: PersonFields): DetailItem[] {
  return [
    { label: "Nombre", value: personName(person), icon: <FiUser /> },
    { label: "Estado", value: person.estado, icon: <FiCheckCircle /> },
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
const beneficiarySections = ["informacion", "progresiones"] as const;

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
      actions={
        permissions?.can_edit
          ? [
              {
                label: "Editar persona",
                to: own
                  ? "/app/perfil/editar"
                  : `/app/personas/${data.id}/editar`,
                icon: <FiEdit2 />,
              },
            ]
          : []
      }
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
  const query = useAdultoDetailQuery(idFromParam(adultoId));
  const data = query.data?.data;
  const person = data?.persona;
  const permissions = query.data?.meta?.permissions;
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
  const photoSrc = useAuthorizedPersonaPhoto({
    personaId: data.persona.id,
    available: data.persona.foto_disponible,
    canDownload: permissions?.can_download_photo,
    version: data.persona.updated_at,
  });
  const actions: ProfileHeaderAction[] = [
    ...(permissions?.can_edit_persona
      ? [
          {
            label: "Editar persona",
            to: `/app/personas/${data.persona.id}/editar?returnTo=/app/personas/adultos/${data.id}`,
            icon: <FiEdit2 />,
          },
        ]
      : []),
    ...(permissions?.can_edit
      ? [{ label: "Editar adulto", to: "editar", icon: <FiEdit2 /> }]
      : []),
    ...(permissions?.can_manage_adult_assignments
      ? [
          {
            label: "Asignar a unidad",
            to: "asignaciones/nueva",
            icon: <FiMapPin />,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(permissions?.can_renew_certificate
      ? [
          {
            label: "Renovar certificado",
            to: "certificado",
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(permissions?.can_download_certificate
      ? [
          {
            label: "Descargar certificado",
            variant: "secondary" as const,
            onClick: () => void downloadCertificate(data.id),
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

async function downloadCertificate(adultoId: number) {
  try {
    const file = await downloadPrivateCertificate(adultoId);
    const anchor = document.createElement("a");
    anchor.href = file.url;
    anchor.download = file.filename ?? "certificado";
    anchor.click();
    URL.revokeObjectURL(file.url);
  } catch {
    toast.error("No fue posible descargar el certificado.");
  }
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
      <h2 id="adult-assignments-title">Asignaciones de unidad</h2>
      {assignments.isLoading ? (
        <p role="status">Cargando asignaciones…</p>
      ) : null}
      {assignments.isError ? (
        <p role="alert">No fue posible cargar las asignaciones.</p>
      ) : null}
      {!assignments.isLoading && !assignments.isError && !items.length ? (
        <p>No hay asignaciones visibles.</p>
      ) : null}
      {items.map((assignment) => (
        <AdultAssignment
          key={assignment.id}
          assignmentId={assignment.id}
          unidad={assignment.unidad_nombre}
          rol={assignment.rol}
        />
      ))}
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
  return (
    <p>
      <strong>{unidad}</strong> · {rol}
      {assignment.data?.meta?.permissions?.can_edit_role ? (
        <Link to={`/app/unidades/adultos/${assignmentId}/editar`}>
          {" "}
          Editar cargo
        </Link>
      ) : null}
    </p>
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
  const visibleSections = permissions?.can_manage_progression
    ? beneficiarySections
    : informationSection;
  const section = useDetailSection(visibleSections, "informacion", {
    ready: true,
  });
  const navigation: ProfileHeaderNavigationItem[] = [
    { id: "informacion", label: "Acerca de", ...section.link("informacion") },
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
    updated_at?: string;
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
  return (
    <PersonInformationLayout
      name={personName(person) || "Apoderado"}
      role="Apoderado"
      sectionTitle="Información del apoderado"
      data={person}
      permissions={permissions}
      backTo="/app/personas/apoderados"
      backLabel="apoderados"
      actions={
        permissions?.can_edit
          ? [
              {
                label: "Editar apoderado",
                to: `/app/personas/apoderados/${data.id}/editar`,
                icon: <FiEdit2 />,
              },
            ]
          : []
      }
      items={[
        ...personItems(person),
        {
          label: "Miembro de comité",
          value: data.es_miembro_comite,
          icon: <FiCheckSquare />,
        },
        {
          label: "Rol de comité",
          value: data.rol_comite,
          icon: <FiBriefcase />,
        },
      ]}
    />
  );
}
