import { FiBriefcase, FiCheckSquare, FiEdit2, FiInfo, FiSlash, FiUsers } from "react-icons/fi";
import { useState } from "react";
import { useParams } from "react-router-dom";

import type { ApoderadoDetail } from "../../../../api/personasApi";
import type { DetailPermissions } from "../../../../api/types";
import { DetailFields } from "../../../../shared/details/DetailFields";
import { DetailState } from "../../../../shared/details/DetailState";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useDetailSection } from "../../../../shared/details/useDetailSection";
import { BackLink } from "../../../../shared/ui/BackLink";
import { PersonProfileHeaderCard } from "../../../../shared/ui/PersonProfileHeaderCard";
import type { ProfileHeaderAction, ProfileHeaderNavigationItem } from "../../../../shared/ui/ProfileHeaderCard";
import { ApoderadoBeneficiariosList } from "../components/ApoderadoBeneficiariosList";
import { idFromParam, personItems, personName } from "../../common/personaDetailPresentation";
import { useAuthorizedPersonaPhoto } from "../../common/hooks/useAuthorizedPersonaPhoto";
import styles from "../../common/styles/PersonaDetailPage.module.css";
import {
  useApoderadoDetailQuery,
  useApoderadoEdicionQuery,
} from "../hooks/useApoderadosQueries";
import { useApoderadoDeactivationMutation } from "../hooks/useApoderadosMutations";
import { ApoderadoDeactivationDialog } from "./ApoderadoDeactivationDialog";

const apoderadoSections = ["informacion", "beneficiarios"] as const;

export function ApoderadoDetailPage() {
  const { apoderadoId } = useParams();
  const query = useApoderadoDetailQuery(idFromParam(apoderadoId));
  const editQuery = useApoderadoEdicionQuery(idFromParam(apoderadoId));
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
    <ApoderadoDetailLayout
      data={data}
      permissions={permissions}
      canEdit={Boolean(editQuery.data?.meta?.permissions?.can_edit)}
      deactivationUnits={query.data?.meta?.deactivation?.unidades ?? []}
    />
  );
}

function ApoderadoDetailLayout({
  data,
  permissions,
  canEdit,
  deactivationUnits,
}: {
  data: ApoderadoDetail;
  permissions?: DetailPermissions;
  canEdit: boolean;
  deactivationUnits: Array<{ id: number; nombre: string }>;
}) {
  const [isDeactivationOpen, setIsDeactivationOpen] = useState(false);
  const deactivation = useApoderadoDeactivationMutation(data.id);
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
    ...(canEdit
      ? [{ label: "Editar", to: `/app/personas/apoderados/${data.id}/editar`, icon: <FiEdit2 /> }]
      : []),
    ...(permissions?.can_manage_beneficiaries
      ? [
          {
            label: "Beneficiarios",
            to: `/app/personas/apoderados/${data.id}/beneficiarios`,
            icon: <FiUsers />,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(data.activo !== false && deactivationUnits.length
      ? [{ label: "Desactivar", onClick: () => setIsDeactivationOpen(true), icon: <FiSlash />, variant: "danger" as const }]
      : []),
  ];
  return (
    <section className={`home-feed ${styles.page}`} aria-label={`Ficha de ${name}`}>
      <PersonProfileHeaderCard
        name={name}
        role="Apoderado"
        headingAs="h1"
        coverFallbackSrc="/images/apoderado.jpg"
        avatarSrc={photoSrc}
        avatarAlt={`Foto de ${name}`}
        avatarFallbackSrc="/images/avatar-default.svg"
        avatarFallbackAlt="Avatar predeterminado"
        actions={actions}
        navigation={navigation}
      />
      <ApoderadoDeactivationDialog
        open={isDeactivationOpen}
        units={deactivationUnits}
        isPending={deactivation.isPending}
        onCancel={() => setIsDeactivationOpen(false)}
        onConfirm={(values) => deactivation.mutateAsync(values)}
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

      <BackLink to="/app/personas/apoderados" label="Volver a apoderados" />
    </section>
  );
}
