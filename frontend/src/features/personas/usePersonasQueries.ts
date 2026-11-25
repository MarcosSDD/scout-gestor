import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { toApiError } from "../../api/errors";
import {
  getAdulto,
  getAdultoEdicion,
  getAdultos,
  getApoderado,
  getApoderadoEdicion,
  getApoderadosBeneficiario,
  getApoderadoBeneficiarios,
  getApoderados,
  getBeneficiario,
  getBeneficiarioEdicion,
  getBeneficiarios,
  getPersona,
  getPersonas,
  getApoderadosAlta,
  getBeneficiariosAltaApoderado,
  type AdultosQueryParams,
  type ApoderadosQueryParams,
  type BeneficiariosQueryParams,
  type PersonasQueryParams,
} from "../../api/personasApi";
import { getBeneficiarioAltaUnidadOptions, getAdultoAltaUnidadOptions } from "../../api/unidadesApi";
import { personasQueryKeys } from "./personasQueryKeys";

function listQuery<T>(key: readonly unknown[], request: () => Promise<T>) {
  return {
    queryKey: key,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      try {
        return await request();
      } catch (error) {
        throw toApiError(error);
      }
    },
  };
}

export const usePersonasQuery = (params: PersonasQueryParams) =>
  useQuery(listQuery(["personas", "list", params], () => getPersonas(params)));
export const useAdultosQuery = (params: AdultosQueryParams) =>
  useQuery(
    listQuery(["personas", "adultos", "list", params], () =>
      getAdultos(params),
    ),
  );
export const useBeneficiariosQuery = (params: BeneficiariosQueryParams) =>
  useQuery(
    listQuery(["personas", "beneficiarios", "list", params], () =>
      getBeneficiarios(params),
    ),
  );
export const useApoderadosQuery = (params: ApoderadosQueryParams) =>
  useQuery(
    listQuery(["personas", "apoderados", "list", params], () =>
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
export const useApoderadoBeneficiariosQuery = (apoderadoId: number, page: number) =>
  useQuery({
    ...listQuery(
      personasQueryKeys.apoderadoBeneficiarios(apoderadoId, page),
      () => getApoderadoBeneficiarios(apoderadoId, page),
    ),
    enabled: apoderadoId > 0,
  });

/** Dedicated endpoint returns only units authorized for this composed operation. */
export const useBeneficiarioAltaUnidadesQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.altaUnidades,
    queryFn: async () => {
      try {
        return await getBeneficiarioAltaUnidadOptions();
      } catch (error) {
        throw toApiError(error);
      }
    },
  });

/** Dedicated endpoint returns only units authorized for the composed adult alta. */
export const useAdultoAltaUnidadesQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.altaAdultoUnidades,
    queryFn: async () => {
      try {
        return await getAdultoAltaUnidadOptions();
      } catch (error) {
        throw toApiError(error);
      }
    },
  });

/**
 * Guardian search for the composed beneficiary alta.
 *
 * Guardians are global (any active adult), so the destination unit is only used
 * to prove the actor may create beneficiaries there; it does not filter options.
 */
export function useBeneficiarioAltaApoderadosPageLoader(unidadId: number) {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      if (unidadId <= 0) return { options: [], hasMore: false };
      const params = { unidad_id: unidadId, search, page };
      const result = await queryClient.fetchQuery({
        queryKey: personasQueryKeys.altaApoderados(params),
        queryFn: async () => {
          try {
            return await getApoderadosAlta({
              unidad_id: unidadId,
              search: search || undefined,
              page,
            });
          } catch (error) {
            throw toApiError(error);
          }
        },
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

export function useApoderadoAltaBeneficiariosPageLoader() {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      const params = { search, page };
      const result = await queryClient.fetchQuery({
        queryKey: personasQueryKeys.altaApoderadoBeneficiarios(params),
        queryFn: async () => {
          try {
            return await getBeneficiariosAltaApoderado({
              search: search || undefined,
              page,
            });
          } catch (error) {
            throw toApiError(error);
          }
        },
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

/** Scoped guardian search used only when adding an existing guardian to a beneficiary. */
export function useApoderadosPageLoader() {
  const queryClient = useQueryClient();
  return useCallback(
    async (search: string, page: number) => {
      const params = { search, page };
      const result = await queryClient.fetchQuery({
        queryKey: ["personas", "apoderados", "list", params],
        queryFn: async () => {
          try {
            return await getApoderados({ search: search || undefined, page });
          } catch (error) {
            throw toApiError(error);
          }
        },
        staleTime: 30_000,
      });
      return {
        options: result.data.map((apoderado) => ({ value: apoderado.id, label: apoderado.persona_nombre })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [queryClient],
  );
}

function detailQuery<T>(key: readonly unknown[], request: () => Promise<T>) {
  return {
    queryKey: key,
    retry: (count: number, error: unknown) => {
      const status = (error as { error?: { status?: number | null } }).error
        ?.status;
      return status !== 401 && status !== 403 && status !== 404 && count < 2;
    },
    queryFn: async () => {
      try {
        return await request();
      } catch (error) {
        throw toApiError(error);
      }
    },
  };
}

export const usePersonaDetailQuery = (id: number) =>
  useQuery(detailQuery(["personas", "detail", id], () => getPersona(id)));
export const useAdultoDetailQuery = (id: number) =>
  useQuery(
    detailQuery(["personas", "adultos", "detail", id], () => getAdulto(id)),
  );
export const useAdultoEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.adultoEdicion(id), () =>
      getAdultoEdicion(id),
    ),
  );
export const useBeneficiarioDetailQuery = (id: number) =>
  useQuery(
    detailQuery(["personas", "beneficiarios", "detail", id], () =>
      getBeneficiario(id),
    ),
  );
export const useBeneficiarioEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.beneficiarioEdicion(id), () =>
      getBeneficiarioEdicion(id),
    ),
  );
export const useApoderadoDetailQuery = (id: number) =>
  useQuery(
    detailQuery(["personas", "apoderados", "detail", id], () =>
      getApoderado(id),
    ),
  );
export const useApoderadoEdicionQuery = (id: number) =>
  useQuery(
    detailQuery(personasQueryKeys.apoderadoEdicion(id), () =>
      getApoderadoEdicion(id),
    ),
  );
