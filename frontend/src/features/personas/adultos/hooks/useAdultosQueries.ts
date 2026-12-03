import { useQuery } from "@tanstack/react-query";

import {
  getAdulto,
  getAdultoEdicion,
  getAdultos,
  type AdultosQueryParams,
} from "../../../../api/personasApi";
import { getAdultoAltaUnidadOptions } from "../../../../api/unidadesApi";
import { detailQuery, listQuery } from "../../common/hooks/personaQueryOptions";
import { personaRequest } from "../../common/personaRequest";
import { personasQueryKeys } from "../../personasQueryKeys";

export const useAdultosQuery = (params: AdultosQueryParams) =>
  useQuery(
    listQuery(personasQueryKeys.adultosList(params), () => getAdultos(params)),
  );

export const useAdultoDetailQuery = (id: number) =>
  useQuery(detailQuery(personasQueryKeys.adulto(id), () => getAdulto(id)));

export const useAdultoEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.adultoEdicion(id), () =>
      getAdultoEdicion(id),
    ),
  );

export const useAdultoAltaUnidadesQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.altaAdultoUnidades,
    queryFn: () => personaRequest(getAdultoAltaUnidadOptions),
  });
