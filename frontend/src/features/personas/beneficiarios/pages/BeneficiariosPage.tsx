import { useState } from "react";
import type { BeneficiariosQueryParams } from "../../../../api/personasApi";
import {
  DataListPage,
  type ListFilter,
} from "../../../../shared/data-list/DataListPage";
import { useListSearchParams } from "../../../../shared/data-list/useListSearchParams";
import { CircularActionLink } from "../../../../shared/ui/CircularActionLink";
import { useUnidadOptionsQuery } from "../../../unidades/hooks/useStructuralQueries";
import { PersonaListCard } from "../../common/components/PersonaListCard";
import { useRamasQuery } from "../../common/hooks/usePersonaQueries";
import {
  personaSearchFilter,
  personaStateFilter,
} from "../../common/personaListFilters";
import styles from "../../common/styles/PersonasPages.module.css";
import { useBeneficiariosQuery } from "../hooks/useBeneficiariosQueries";

export function BeneficiariosPage() {
  const list = useListSearchParams([
    "search",
    "estado",
    "unidad_id",
    "rama_id",
  ]);
  return (
    <BeneficiariosList
      key={`${list.params.rama_id ?? ""}-${list.params.unidad_id ?? ""}`}
      list={list}
    />
  );
}

function BeneficiariosList({
  list,
}: {
  list: ReturnType<typeof useListSearchParams>;
}) {
  const [ramaId, setRamaId] = useState(() => String(list.params.rama_id ?? ""));
  const [unidadId, setUnidadId] = useState(() =>
    String(list.params.unidad_id ?? ""),
  );
  const ramas = useRamasQuery();
  const unidades = useUnidadOptionsQuery(numberOrUndefined(ramaId));
  const query = useBeneficiariosQuery({
    ...list.params,
    include_card_meta: true,
    unidad_id: numberOrUndefined(list.params.unidad_id),
    rama_id: numberOrUndefined(list.params.rama_id),
  } as BeneficiariosQueryParams);
  const ramaOptions = ramas.data?.data.map((rama) => ({
    value: String(rama.id),
    label: rama.nombre,
  })) ?? [];
  const unidadOptions = unidades.data?.data.map((unidad) => ({
    value: String(unidad.id),
    label: `${unidad.nombre} · ${unidad.grupo_nombre}${unidad.estado === "INACTIVA" ? " · Inactiva" : ""}`,
  })) ?? [];
  const filters: ListFilter[] = [
    personaSearchFilter,
    personaStateFilter,
    {
      name: "rama_id",
      label: "Rama",
      type: "select",
      options: ramaOptions,
      value: ramaId,
      loading: ramas.isLoading,
      disabled: ramas.isError,
      emptyOption: ramas.isError
        ? "No fue posible cargar ramas."
        : ramaOptions.length === 0 && !ramas.isLoading
          ? "No hay ramas disponibles."
          : "Todas",
      onChange: (event) => {
        setRamaId(event.target.value);
        setUnidadId("");
      },
    },
    {
      name: "unidad_id",
      label: "Unidad",
      type: "select",
      options: unidadOptions,
      value: unidadId,
      loading: unidades.isLoading,
      disabled: !ramaId || unidades.isError,
      emptyOption: !ramaId
        ? "Selecciona una rama primero"
        : unidades.isError
          ? "No fue posible cargar unidades."
          : unidadOptions.length === 0 && !unidades.isLoading
            ? "No hay unidades disponibles."
            : "Todas",
      onChange: (event) => setUnidadId(event.target.value),
    },
  ];
  return (
    <DataListPage
      eyebrow="Gestion de personas"
      title="Beneficiarios"
      description="Beneficiarios dentro de las unidades autorizadas."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={filters}
      params={list.params}
      listClassName={styles.cards}
      renderItem={(item) => (
        <PersonaListCard
          personaId={item.persona}
          name={item.persona_nombre}
          role="Beneficiario"
          to={`/app/personas/beneficiarios/${item.id}`}
          cardMeta={query.data?.meta?.cards?.[item.id]}
          inactive={item.activo === false}
        />
      )}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
      heroAction={
        <CircularActionLink
          to="/app/personas/beneficiarios/nuevo"
          label="Nuevo Beneficiario"
        />
      }
    />
  );
}

function numberOrUndefined(value: unknown) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
}
