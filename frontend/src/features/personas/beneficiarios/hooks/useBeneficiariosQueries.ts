import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getApoderadosAlta,
  getBeneficiario,
  getBeneficiarioEdicion,
  getBeneficiarios,
  type BeneficiariosQueryParams,
} from "../../../../api/personasApi";
import {
  getBeneficiarioAltaUnidadOptions,
  getUnidades,
} from "../../../../api/unidadesApi";
import { unidadesQueryKeys } from "../../../unidades/unidadesQueryKeys";
import { detailQuery, listQuery } from "../../common/hooks/personaQueryOptions";
import { personaRequest } from "../../common/personaRequest";
import { personasQueryKeys } from "../../personasQueryKeys";

export const useBeneficiariosQuery = (params: BeneficiariosQueryParams) =>
  useQuery(
    listQuery(personasQueryKeys.beneficiariosList(params), () =>
      getBeneficiarios(params),
    ),
  );

export const useBeneficiarioDetailQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.beneficiario(id), () => getBeneficiario(id)),
  );

export const useBeneficiarioEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.beneficiarioEdicion(id), () =>
      getBeneficiarioEdicion(id),
    ),
  );

export const useBeneficiarioAltaUnidadesQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.altaUnidades,
    queryFn: () => personaRequest(getBeneficiarioAltaUnidadOptions),
  });

export function useBeneficiarioAltaApoderadosPageLoader(unidadId: number) {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      if (unidadId <= 0) return { options: [], hasMore: false };
      const params = { unidad_id: unidadId, search, page };
      const result = await queryClient.fetchQuery({
        queryKey: personasQueryKeys.altaApoderados(params),
        queryFn: () =>
          personaRequest(() =>
            getApoderadosAlta({
              unidad_id: unidadId,
              search: search || undefined,
              page,
            }),
          ),
        staleTime: 30_000,
      });
      return {
        options: result.data.map((apoderado) => ({
          value: apoderado.id,
          label: apoderado.nombre_completo,
        })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [queryClient, unidadId],
  );
}

export function useUnidadesSeleccionPageLoader(ramaId?: number) {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      if (!ramaId) return { options: [], hasMore: false };
      const params = { rama_id: ramaId, estado: "ACTIVA", search, page };
      const result = await queryClient.fetchQuery({
        queryKey: unidadesQueryKeys.list(params),
        queryFn: () => personaRequest(() => getUnidades(params)),
        staleTime: 30_000,
      });
      return {
        options: result.data.map((unit) => ({
          value: unit.id,
          label: unit.nombre,
        })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [queryClient, ramaId],
  );
}
