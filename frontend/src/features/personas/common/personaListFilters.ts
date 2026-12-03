import type { ListFilter } from "../../../shared/data-list/DataListPage";

export const personaStateFilter: ListFilter = {
  name: "estado",
  label: "Estado",
  type: "select",
  options: [
    { value: "ACTIVO", label: "Activo" },
    { value: "INACTIVO", label: "Inactivo" },
  ],
};

export const personaSearchFilter: ListFilter = {
  name: "search",
  label: "Buscar",
  type: "search",
};
