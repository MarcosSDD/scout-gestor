import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { toApiError } from "../../api/errors";
import {
  getAdulto,
  getAdultos,
  getApoderado,
  getApoderadoEdicion,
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

export const useBeneficiarioAltaApoderadosQuery = (
  unidadId: number,
  search: string,
  page: number,
) =>
  useQuery({
    queryKey: personasQueryKeys.altaApoderados({ unidad_id: unidadId, search, page }),
    enabled: unidadId > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      try {
        return await getApoderadosAlta({ unidad_id: unidadId, search: search || undefined, page });
      } catch (error) {
        throw toApiError(error);
      }
    },
  });

export const useApoderadoAltaBeneficiariosQuery = (search: string, page: number) =>
  useQuery({
    queryKey: personasQueryKeys.altaApoderadoBeneficiarios({ search, page }),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      try {
        return await getBeneficiariosAltaApoderado({ search: search || undefined, page });
      } catch (error) {
        throw toApiError(error);
      }
    },
  });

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
