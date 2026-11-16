import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { getRamas } from "../../api/catalogosApi";
import type {
  AdultoListItem,
  AdultosQueryParams,
  ApoderadosQueryParams,
  BeneficiariosQueryParams,
  PersonaListItem,
  PersonasQueryParams,
} from "../../api/personasApi";
import { toApiError } from "../../api/errors";
import {
  DataListPage,
  type ListFilter,
} from "../data-list/DataListPage";
import { useListSearchParams } from "../data-list/useListSearchParams";
import {
  useAdultosQuery,
  useApoderadosQuery,
  useBeneficiariosQuery,
  usePersonasQuery,
} from "./usePersonasQueries";
import { useUnidadOptionsQuery } from "../unidades/useStructuralQueries";
import { CircularActionLink } from "../ui/CircularActionLink";
import { PersonaListCard } from "./PersonaListCard";
import styles from "./PersonasPages.module.css";

const stateFilter: ListFilter = {
  name: "estado",
  label: "Estado",
  type: "select",
  options: [
    { value: "ACTIVO", label: "Activo" },
    { value: "INACTIVO", label: "Inactivo" },
  ],
};
const searchFilter: ListFilter = {
  name: "search",
  label: "Buscar",
  type: "search",
};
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

export function PersonasPage() {
  const list = useListSearchParams(["search", "estado"]);
  const query = usePersonasQuery(list.params as PersonasQueryParams);
  return (
    <DataListPage<PersonaListItem>
      eyebrow="Gestion"
      title="Personas"
      description="Personas disponibles para tu perfil, con datos de identificacion minima."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={[searchFilter, stateFilter]}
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

export function AdultosPage() {
  const list = useListSearchParams([
    "search",
    "estado",
    "rol_principal",
    "certificado_vigente",
  ]);
  const query = useAdultosQuery({ ...list.params, include_card_meta: true } as AdultosQueryParams);
  const filters: ListFilter[] = [
    searchFilter,
    stateFilter,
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
        { value: "false", label: "Vencido" },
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
          <>
            <CircularActionLink to="/app/personas/adultos/nuevo-dirigente" label="Nuevo dirigente" />
            <CircularActionLink to="/app/personas/adultos/nuevo-guiadora" label="Nueva guiadora" />
          </>
        ) : undefined
      }
      renderItem={(item) => <PersonaListCard personaId={item.persona}
        name={item.persona_nombre} role={adultRoleLabel(item)}
        to={`/app/personas/adultos/${item.id}`} cardMeta={query.data?.meta?.cards?.[item.id]} />}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
    />
  );
}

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
  const ramas = useQuery({
    queryKey: ["catalogos", "ramas", { activa: true }],
    queryFn: async () => {
      try {
        return await getRamas({ activa: true });
      } catch (error) {
        throw toApiError(error);
      }
    },
  });
  const unidades = useUnidadOptionsQuery(numberOrUndefined(ramaId));
  const query = useBeneficiariosQuery({
    ...list.params,
    include_card_meta: true,
    unidad_id: numberOrUndefined(list.params.unidad_id),
    rama_id: numberOrUndefined(list.params.rama_id),
  } as BeneficiariosQueryParams);
  const ramaOptions =
    ramas.data?.data.map((rama) => ({
      value: String(rama.id),
      label: rama.nombre,
    })) ?? [];
  const unidadOptions =
    unidades.data?.data.map((unidad) => ({
      value: String(unidad.id),
      label: `${unidad.nombre} · ${unidad.grupo_nombre}${unidad.estado === "INACTIVA" ? " · Inactiva" : ""}`,
    })) ?? [];
  const ramaEmpty = ramas.isError
    ? "No fue posible cargar ramas."
    : ramaOptions.length === 0 && !ramas.isLoading
      ? "No hay ramas disponibles."
      : "Todas";
  const unidadEmpty = !ramaId
    ? "Selecciona una rama primero"
    : unidades.isError
      ? "No fue posible cargar unidades."
      : unidadOptions.length === 0 && !unidades.isLoading
        ? "No hay unidades disponibles."
        : "Todas";
  const filters: ListFilter[] = [
    searchFilter,
    stateFilter,
    {
      name: "rama_id",
      label: "Rama",
      type: "select",
      options: ramaOptions,
      value: ramaId,
      loading: ramas.isLoading,
      disabled: ramas.isError,
      emptyOption: ramaEmpty,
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
      emptyOption: unidadEmpty,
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
      renderItem={(item) => <PersonaListCard personaId={item.persona}
        name={item.persona_nombre} role="Beneficiario"
        to={`/app/personas/beneficiarios/${item.id}`} cardMeta={query.data?.meta?.cards?.[item.id]} />}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
       heroAction={<CircularActionLink to="/app/personas/beneficiarios/nuevo" label="Nuevo Beneficiario" />}
    />
  );
}

export function ApoderadosPage() {
  const list = useListSearchParams(["search", "estado", "es_miembro_comite"]);
   const query = useApoderadosQuery({ ...list.params, include_card_meta: true } as ApoderadosQueryParams);
  const filters: ListFilter[] = [
    searchFilter,
    stateFilter,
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
      renderItem={(item) => <PersonaListCard personaId={item.persona}
        name={item.persona_nombre}
        role={(item.es_miembro_comite && item.rol_comite.trim()) || "Apoderado"}
        to={`/app/personas/apoderados/${item.id}`} cardMeta={query.data?.meta?.cards?.[item.id]} />}
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
       heroAction={query.data?.meta?.permissions?.can_create ? <CircularActionLink to="/app/personas/apoderados/nuevo" label="Nuevo apoderado" /> : undefined}
    />
  );
}

function numberOrUndefined(value: unknown) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
}
