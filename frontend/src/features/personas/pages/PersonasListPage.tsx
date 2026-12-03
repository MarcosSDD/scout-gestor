import type {
  PersonaListItem,
  PersonasQueryParams,
} from "../../../api/personasApi";
import { DataListPage } from "../../../shared/data-list/DataListPage";
import { useListSearchParams } from "../../../shared/data-list/useListSearchParams";
import {
  personaSearchFilter,
  personaStateFilter,
} from "../common/personaListFilters";
import { usePersonasQuery } from "../common/hooks/usePersonaQueries";

export function PersonasListPage() {
  const list = useListSearchParams(["search", "estado"]);
  const query = usePersonasQuery(list.params as PersonasQueryParams);
  return (
    <DataListPage<PersonaListItem>
      eyebrow="Gestion"
      title="Personas"
      description="Personas disponibles para tu perfil, con datos de identificacion minima."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={[personaSearchFilter, personaStateFilter]}
      params={list.params}
      columns={[
        { label: "Nombre", render: (item) => item.nombre_completo },
        { label: "Estado", render: (item) => item.estado },
      ]}
      detailPath={(item) => `/app/personas/${item.id}`}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
    />
  );
}
