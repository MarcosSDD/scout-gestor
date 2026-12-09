import type { AdultoListItem, AdultosQueryParams } from "../../../../api/personasApi";
import {
  DataListPage,
  type ListFilter,
} from "../../../../shared/data-list/DataListPage";
import { useListSearchParams } from "../../../../shared/data-list/useListSearchParams";
import { CircularActionLink } from "../../../../shared/ui/CircularActionLink";
import { PersonaListCard } from "../../common/components/PersonaListCard";
import {
  personaSearchFilter,
  personaStateFilter,
} from "../../common/personaListFilters";
import styles from "../../common/styles/PersonasPages.module.css";
import { useAdultosQuery } from "../hooks/useAdultosQueries";

const adultRoleLabels: Record<string, string> = {
  GUIA: "Guiadora",
  GUIADORA: "Guiadora",
  DIRIGENTE: "Dirigente",
  RESP_GRUPO: "Responsable de grupo",
  APODERADO: "Apoderado",
  COLABORADOR: "Colaborador",
};

function adultRoleLabel({
  rol_principal: role,
  rol_principal_display: display,
}: AdultoListItem) {
  return display?.trim() || adultRoleLabels[role] || role.trim() || "Adulto";
}

export function AdultosPage() {
  const list = useListSearchParams([
    "search",
    "estado",
    "rol_principal",
    "certificado_vigente",
  ]);
  const query = useAdultosQuery({
    ...list.params,
    include_card_meta: true,
  } as AdultosQueryParams);
  const filters: ListFilter[] = [
    personaSearchFilter,
    personaStateFilter,
    {
      name: "rol_principal",
      label: "Rol",
      type: "select",
      options: [
        { value: "GUIADORA", label: "Guiadora" },
        { value: "DIRIGENTE", label: "Dirigente" },
        { value: "RESP_GRUPO", label: "Responsable de grupo" },
        { value: "APODERADO", label: "Apoderado" },
        { value: "COLABORADOR", label: "Colaborador" },
      ],
    },
    {
      name: "certificado_vigente",
      label: "Certificado",
      type: "select",
      options: [
        { value: "true", label: "Vigente" },
        { value: "false", label: "No vigente" },
      ],
    },
  ];
  return (
    <DataListPage
      eyebrow="Gestion de personas"
      title="Guías y Dirigentes"
      description="Equipo adulto visible sin exponer documentos sensibles."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={filters}
      params={list.params}
      listClassName={styles.cards}
      heroAction={
        query.data?.meta?.permissions?.can_create ? (
          <CircularActionLink
            to="/app/personas/adultos/nuevo"
            label="Nueva guiadora / dirigente"
          />
        ) : undefined
      }
      renderItem={(item) => (
        <PersonaListCard
          personaId={item.persona}
          name={item.persona_nombre}
          role={adultRoleLabel(item)}
          to={`/app/personas/adultos/${item.id}`}
          cardMeta={query.data?.meta?.cards?.[item.id]}
          inactive={!item.activo}
        />
      )}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
    />
  );
}
