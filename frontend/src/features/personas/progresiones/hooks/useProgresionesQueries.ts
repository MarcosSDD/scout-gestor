import { useQuery } from "@tanstack/react-query";

import {
  getAreasDesarrollo,
  getProgresion,
  getProgresiones,
} from "../../../../api/personasApi";
import { personaRequest } from "../../common/personaRequest";
import { personasQueryKeys } from "../../personasQueryKeys";

export const useAreasDesarrolloQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.areasDesarrollo,
    queryFn: () => personaRequest(getAreasDesarrollo),
  });

export const useProgresionesQuery = (
  beneficiario: number,
  params: { page?: number; page_size?: number } = {},
) =>
  useQuery({
    queryKey: personasQueryKeys.progresiones(beneficiario, {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
    }),
    queryFn: () => personaRequest(() => getProgresiones({ beneficiario_id: beneficiario, ...params })),
    enabled: beneficiario > 0,
  });

export const useProgresionQuery = (id: number) =>
  useQuery({
    queryKey: personasQueryKeys.progresion(id),
    queryFn: () => personaRequest(() => getProgresion(id)),
    enabled: id > 0,
  });
