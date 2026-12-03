import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getApoderado,
  getApoderadoBeneficiarios,
  getApoderadoEdicion,
  getApoderados,
  getApoderadosBeneficiario,
  getBeneficiariosAltaApoderado,
  type ApoderadosQueryParams,
} from "../../../../api/personasApi";
import { detailQuery, listQuery } from "../../common/hooks/personaQueryOptions";
import { personaRequest } from "../../common/personaRequest";
import { personasQueryKeys } from "../../personasQueryKeys";

export const useApoderadosQuery = (params: ApoderadosQueryParams) =>
  useQuery(
    listQuery(personasQueryKeys.apoderadosList(params), () =>
      getApoderados(params),
    ),
  );

export const useApoderadosBeneficiarioQuery = (
  beneficiarioId: number,
  enabled = true,
) =>
  useQuery({
    ...listQuery(
      personasQueryKeys.apoderadosBeneficiario(beneficiarioId),
      () => getApoderadosBeneficiario(beneficiarioId),
    ),
    enabled: enabled && beneficiarioId > 0,
  });

export const useApoderadoBeneficiariosQuery = (
  apoderadoId: number,
  page: number,
) =>
  useQuery({
    ...listQuery(
      personasQueryKeys.apoderadoBeneficiarios(apoderadoId, page),
      () => getApoderadoBeneficiarios(apoderadoId, page),
    ),
    enabled: apoderadoId > 0,
  });

export const useApoderadoDetailQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.apoderado(id), () => getApoderado(id)),
  );

export const useApoderadoEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.apoderadoEdicion(id), () =>
      getApoderadoEdicion(id),
    ),
  );

export function useApoderadoAltaBeneficiariosPageLoader() {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      const params = { search, page };
      const result = await queryClient.fetchQuery({
        queryKey: personasQueryKeys.altaApoderadoBeneficiarios(params),
        queryFn: () =>
          personaRequest(() =>
            getBeneficiariosAltaApoderado({
              search: search || undefined,
              page,
            }),
          ),
        staleTime: 30_000,
      });
      return {
        options: result.data.map((beneficiario) => ({
          value: beneficiario.id,
          label: beneficiario.nombre_completo,
        })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [queryClient],
  );
}

export function useApoderadosPageLoader() {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      const params = { search, page };
      const result = await queryClient.fetchQuery({
        queryKey: personasQueryKeys.apoderadosList(params),
        queryFn: () =>
          personaRequest(() =>
            getApoderados({ search: search || undefined, page }),
          ),
        staleTime: 30_000,
      });
      return {
        options: result.data.map((apoderado) => ({
          value: apoderado.id,
          label: apoderado.persona_nombre,
        })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [queryClient],
  );
}
