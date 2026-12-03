import { useQuery } from "@tanstack/react-query";

import { getRamas } from "../../../../api/catalogosApi";
import {
  getPersona,
  getPersonas,
  type PersonasQueryParams,
} from "../../../../api/personasApi";
import { personasQueryKeys } from "../../personasQueryKeys";
import { personaRequest } from "../personaRequest";
import { detailQuery, listQuery } from "./personaQueryOptions";

export const usePersonasQuery = (params: PersonasQueryParams) =>
  useQuery(
    listQuery(personasQueryKeys.list(params), () => getPersonas(params)),
  );

export const usePersonaDetailQuery = (id: number) =>
  useQuery(detailQuery(personasQueryKeys.persona(id), () => getPersona(id)));

export const useRamasQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.ramas,
    queryFn: () => personaRequest(() => getRamas({ activa: true })),
  });
