import {
  FiBriefcase,
  FiCheckSquare,
  FiEdit2,
  FiInfo,
  FiMapPin,
  FiRotateCcw,
  FiSlash,
  FiUserCheck,
  FiUsers,
} from "react-icons/fi";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import type { AdultoDetail } from "../../../../api/personasApi";
import type { DetailPermissions } from "../../../../api/types";
import { DetailFields } from "../../../../shared/details/DetailFields";
import { DetailState } from "../../../../shared/details/DetailState";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useDetailSection } from "../../../../shared/details/useDetailSection";
import { BackLink } from "../../../../shared/ui/BackLink";
import { PersonProfileHeaderCard } from "../../../../shared/ui/PersonProfileHeaderCard";
import type {
  ProfileHeaderAction,
  ProfileHeaderNavigationItem,
} from "../../../../shared/ui/ProfileHeaderCard";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
} from "../../../unidades/hooks/useStructuralQueries";
import {
  useAuthorizedPersonaCover,
  useAuthorizedPersonaPhoto,
} from "../../common/hooks/useAuthorizedPersonaPhoto";
import {
  idFromParam,
  personItems,
  personName,
} from "../../common/personaDetailPresentation";
import styles from "../../common/styles/PersonaDetailPage.module.css";
import {
  useAdultoDetailQuery,
  useAdultoEdicionQuery,
} from "../hooks/useAdultosQueries";
import {
  useAdultoDeactivationMutation,
  useAdultoReactivationMutation,
  useSendAdultoInvitationMutation,
} from "../hooks/useAdultosMutations";
import { AdultoDeactivationDialog } from "./AdultoDeactivationDialog";
import { AdultoReactivationDialog } from "./AdultoReactivationDialog";

const adultSections = ["informacion", "asignaciones"] as const;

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
  const deactivation = useAdultoDeactivationMutation(data.id);
  const reactivation = useAdultoReactivationMutation(data.id);
  const [isDeactivationOpen, setIsDeactivationOpen] = useState(false);
  const [isReactivationOpen, setIsReactivationOpen] = useState(false);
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
            label: "Editar",
            to: "editar",
            icon: <FiEdit2 />,
          },
        ]
      : []),
    ...(permissions?.can_renew_certificate
      ? [
          {
            label: data.certificado_vigencia_hasta
              ? "Renovar certificado"
              : "Cargar certificado",
            to: "certificado",
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(permissions?.can_deactivate && data.activo
      ? [
          {
            label: "Dar de baja",
            onClick: () => setIsDeactivationOpen(true),
            icon: <FiSlash />,
            variant: "danger" as const,
          },
        ]
      : []),
    ...(permissions?.can_reactivate && data.activo === false
      ? [
          {
            label: "Reactivar",
            onClick: () => setIsReactivationOpen(true),
            icon: <FiRotateCcw />,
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
      <PersonProfileHeaderCard
        name={name}
        role="Adulto"
        headingAs="h1"
        coverSrc={coverSrc}
        coverFallbackSrc="/images/default-bg.jpg"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
        navigation={navigation}
        invitation={
          permissions?.can_send_invitation
            ? {
                canSend: true,
                isPending: invitation.isPending,
                onSend: async () => {
                  try {
                    const result = await invitation.mutateAsync();
                    if (result.data.delivery_status === "ENVIADA") {
                      toast.success("Invitación enviada.");
                    } else {
                      toast.warning(
                        "La invitación quedó registrada, pero el correo no pudo confirmarse como entregado.",
                      );
                    }
                  } catch (error) {
                    toast.error(toApiError(error).error.message);
                    throw error;
                  }
                },
              }
            : undefined
        }
      />
      <AdultoDeactivationDialog
        open={isDeactivationOpen}
        isPending={deactivation.isPending}
        onCancel={() => setIsDeactivationOpen(false)}
        onConfirm={(reason) => deactivation.mutateAsync(reason)}
      />
      <AdultoReactivationDialog
        open={isReactivationOpen}
        isPending={reactivation.isPending}
        onCancel={() => setIsReactivationOpen(false)}
        onConfirm={(reason) => reactivation.mutateAsync(reason)}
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
      <BackLink to="/app/personas/adultos" label="Volver a adultos" />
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
