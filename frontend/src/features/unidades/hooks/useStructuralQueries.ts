import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import {
  getAdultoOptions,
  getAdultoUnidadRol,
  getAdultoUnidadRoles,
  getBeneficiarioOptions,
  getCiclo,
  getCiclos,
  getGrupoOptions,
  getMembresiaDestinoOptions,
  getOpcionesAsignacionAdulto,
  getSubgrupo,
  getSubgrupoMiembro,
  getSubgrupoMiembros,
  getSubgrupos,
  getUnidadOptions,
  type OptionParams,
} from "../../../api/unidadesApi";
import { toApiError } from "../../../api/errors";
import { unidadesQueryKeys } from "../unidadesQueryKeys";

const retry = (count: number, error: unknown) => {
  const status = (error as { error?: { status?: number } }).error?.status;
  return status !== 401 && status !== 403 && status !== 404 && count < 2;
};
const safe =
  <T>(request: () => Promise<T>) =>
  async () => {
    try {
      return await request();
    } catch (error) {
      throw toApiError(error);
    }
  };

export const useSubgruposQuery = (params: {
  unidad_id?: number;
  page?: number;
}) =>
  useQuery({
    queryKey: unidadesQueryKeys.subgrupos(params),
    placeholderData: keepPreviousData,
    queryFn: safe(() => getSubgrupos(params)),
  });

export const useSubgrupoQuery = (id: number) =>
  useQuery({
    queryKey: unidadesQueryKeys.subgrupo(id),
    enabled: id > 0,
    retry,
    queryFn: safe(() => getSubgrupo(id)),
  });

export const useMiembrosQuery = (params: {
  subgrupo_id?: number;
  beneficiario_id?: number;
  page?: number;
}) =>
  useQuery({
    queryKey: unidadesQueryKeys.miembros(params),
    placeholderData: keepPreviousData,
    queryFn: safe(() => getSubgrupoMiembros(params)),
  });

export const useMiembroQuery = (id: number) =>
  useQuery({
    queryKey: unidadesQueryKeys.miembro(id),
    enabled: id > 0,
    retry,
    queryFn: safe(() => getSubgrupoMiembro(id)),
  });

export const useAdultoRolesQuery = (params: {
  unidad_id?: number;
  adulto_id?: number;
  page?: number;
}) =>
  useQuery({
    queryKey: unidadesQueryKeys.adultos(params),
    placeholderData: keepPreviousData,
    queryFn: safe(() => getAdultoUnidadRoles(params)),
  });

/** Destinations for a new assignment, already scoped and filtered by the backend. */
export const useAdultoAsignacionOpcionesQuery = (
  adultoId: number,
  enabled = true,
) =>
  useQuery({
    queryKey: unidadesQueryKeys.options("asignaciones-adulto", {
      adulto_id: adultoId,
    }),
    enabled: enabled && adultoId > 0,
    retry,
    queryFn: safe(() => getOpcionesAsignacionAdulto(adultoId)),
  });

export const useAdultoRolQuery = (id: number) =>
  useQuery({
    queryKey: unidadesQueryKeys.adulto(id),
    enabled: id > 0,
    retry,
    queryFn: safe(() => getAdultoUnidadRol(id)),
  });

export const useCiclosQuery = (params: { unidad_id: number; activo?: boolean }) =>
  useQuery({
    queryKey: unidadesQueryKeys.ciclos(params),
    enabled: params.unidad_id > 0,
    queryFn: safe(() => getCiclos(params)),
  });

export const useCicloQuery = (id: number) =>
  useQuery({
    queryKey: unidadesQueryKeys.ciclo(id), enabled: id > 0, retry,
    queryFn: safe(() => getCiclo(id)),
  });

export function useOptionQuery(
  kind: "grupos" | "beneficiarios" | "adultos" | "destinos",
  params: OptionParams,
) {
  const request = {
    grupos: getGrupoOptions,
    beneficiarios: getBeneficiarioOptions,
    adultos: getAdultoOptions,
    destinos: getMembresiaDestinoOptions,
  }[kind];
  return useQuery({
    queryKey: unidadesQueryKeys.options(kind, params),
    enabled:
      kind === "grupos" ||
      Boolean(params.unidad_id || params.miembro_id || params.subgrupo_id),
    placeholderData: keepPreviousData,
    queryFn: safe(() => request(params)),
  });
}

export function useOptionPageLoader(
  kind: "grupos" | "adultos" | "beneficiarios" | "destinos",
  params: OptionParams,
) {
  const client = useQueryClient();
  const request = {
    grupos: getGrupoOptions,
    adultos: getAdultoOptions,
    beneficiarios: getBeneficiarioOptions,
    destinos: getMembresiaDestinoOptions,
  }[kind];

  return useCallback(
    async (search: string, page: number) => {
      const queryParams = { ...params, search, page };
      const result = await client.fetchQuery({
        queryKey: unidadesQueryKeys.options(kind, queryParams),
        queryFn: safe(() => request(queryParams)),
        retry: false,
        staleTime: 30_000,
      });
      return {
        options: result.data.map((option) => ({
          value: option.id,
          label:
            "unidad_nombre" in option
              ? `${option.unidad_nombre} · ${option.nombre}`
              : option.nombre,
        })),
        hasMore: Boolean(result.meta?.next),
      };
    },
    [client, kind, params, request],
  );
}

export function useUnidadOptionsQuery(ramaId?: number) {
  const params = ramaId ? { rama_id: ramaId } : {};
  return useQuery({
    queryKey: unidadesQueryKeys.options("unidades", params),
    enabled: Boolean(ramaId),
    queryFn: safe(() => getUnidadOptions({ rama_id: ramaId! })),
  });
}
