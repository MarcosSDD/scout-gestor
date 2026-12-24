import {
  FiBriefcase,
  FiEdit2,
  FiFlag,
  FiGitBranch,
  FiGrid,
  FiInfo,
  FiKey,
  FiUserCheck,
} from "react-icons/fi";
import { useParams } from "react-router-dom";

import type { DetailPermissions } from "../../../../api/types";
import {
  DetailFields,
  type DetailItem,
} from "../../../../shared/details/DetailFields";
import { DetailState } from "../../../../shared/details/DetailState";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useDetailSection } from "../../../../shared/details/useDetailSection";
import { BackLink } from "../../../../shared/ui/BackLink";
import { PersonProfileHeaderCard } from "../../../../shared/ui/PersonProfileHeaderCard";
import type { ProfileHeaderAction } from "../../../../shared/ui/ProfileHeaderCard";
import { usePersonaDetailQuery } from "../hooks/usePersonaQueries";
import {
  useAuthorizedPersonaCover,
  useAuthorizedPersonaPhoto,
} from "../hooks/useAuthorizedPersonaPhoto";
import {
  idFromParam,
  personItems,
  personName,
  type PersonFields,
} from "../personaDetailPresentation";
import styles from "../styles/PersonaDetailPage.module.css";

const informationSection = ["informacion"] as const;
export function PersonaDetailContent({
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
        ...(own
          ? [
              {
                label: "Cambiar contraseña",
                to: "/app/perfil/cambiar-contrasena",
                icon: <FiKey />,
                variant: "secondary" as const,
              },
            ]
          : []),
      ]}
      items={personItems(data)}
    />
  );
}
export function PersonInformationLayout({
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
      <PersonProfileHeaderCard
        name={name}
        role={role}
        headingAs="h1"
        coverSrc={coverSrc}
        coverFallbackSrc="/images/default-bg.jpg"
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
              <SectionHeader
                id="person-membership-title"
                title="Mi vinculación scout"
                icon={<FiBriefcase />}
              />
              {data.vinculaciones.map((vinculacion, index) => (
                <DetailFields
                  key={`${vinculacion.unidad}-${index}`}
                  items={[
                    {
                      label: "Grupo",
                      value: vinculacion.grupo,
                      icon: <FiFlag />,
                    },
                    {
                      label: "Rama",
                      value: vinculacion.rama,
                      icon: <FiGitBranch />,
                    },
                    {
                      label: "Rol",
                      value: vinculacion.rol,
                      icon: <FiUserCheck />,
                    },
                    {
                      label: "Unidad",
                      value: vinculacion.unidad,
                      icon: <FiGrid />,
                    },
                    {
                      label: "Cargo en la unidad",
                      value: vinculacion.cargo,
                      icon: <FiBriefcase />,
                    },
                  ]}
                />
              ))}
            </>
          ) : null}
        </section>
      ) : null}
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
    </section>
  );
}
