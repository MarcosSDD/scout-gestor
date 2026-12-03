import type { ApoderadosQueryParams } from "../../../../api/personasApi";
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
import { useApoderadosQuery } from "../hooks/useApoderadosQueries";

export function ApoderadosPage() {
  const list = useListSearchParams(["search", "estado", "es_miembro_comite"]);
  const query = useApoderadosQuery({
    ...list.params,
    include_card_meta: true,
  } as ApoderadosQueryParams);
  const filters: ListFilter[] = [
    personaSearchFilter,
    personaStateFilter,
    {
      name: "es_miembro_comite",
      label: "Comite",
      type: "select",
      options: [
        { value: "true", label: "Miembro" },
        { value: "false", label: "No miembro" },
      ],
    },
  ];
  return (
    <DataListPage
      eyebrow="Gestion de personas"
      title="Apoderados"
      description="Apoderados disponibles segun tu alcance de datos."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={filters}
      params={list.params}
      listClassName={styles.cards}
      renderItem={(item) => (
        <PersonaListCard
          personaId={item.persona}
          name={item.persona_nombre}
          role={(item.es_miembro_comite && item.rol_comite.trim()) || "Apoderado"}
          to={`/app/personas/apoderados/${item.id}`}
          cardMeta={query.data?.meta?.cards?.[item.id]}
        />
      )}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
      heroAction={
        query.data?.meta?.permissions?.can_create ? (
          <CircularActionLink
            to="/app/personas/apoderados/nuevo"
            label="Nuevo apoderado"
          />
        ) : undefined
      }
    />
  );
}
