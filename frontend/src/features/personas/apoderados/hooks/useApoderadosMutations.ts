import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  bajaApoderadoBeneficiario,
  createApoderadoAlta,
  createApoderadoBeneficiario,
  patchApoderadoEdicion,
  type ApoderadoAltaPayload,
  type ApoderadoBeneficiarioPayload,
  type ApoderadoEdicionPatch,
} from "../../../../api/personasApi";
import { personaRequest } from "../../common/personaRequest";
import {
  invalidateApoderadoAlta,
  invalidateApoderadoBeneficiarios,
  invalidateApoderadoEdicion,
  invalidateBeneficiarioApoderados,
} from "../../personasInvalidations";

export function useApoderadoAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoAltaPayload) =>
      personaRequest(() => createApoderadoAlta(values)),
    onSuccess: () => invalidateApoderadoAlta(queryClient),
  });
}

export function useApoderadoBeneficiarioMutation(beneficiarioId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoBeneficiarioPayload) =>
      personaRequest(() => createApoderadoBeneficiario(values)),
    onSuccess: () => invalidateBeneficiarioApoderados(queryClient, beneficiarioId),
  });
}

export function useApoderadoBeneficiariosMutation(apoderadoId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoBeneficiarioPayload) =>
      personaRequest(() => createApoderadoBeneficiario(values)),
    onSuccess: () => invalidateApoderadoBeneficiarios(queryClient, apoderadoId),
  });
}

export function useBajaApoderadoBeneficiarioMutation(
  apoderadoId: number,
  beneficiarioId?: number,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) =>
      personaRequest(() => bajaApoderadoBeneficiario(id, motivo)),
    onSuccess: () => {
      invalidateApoderadoBeneficiarios(queryClient, apoderadoId);
      if (beneficiarioId) {
        invalidateBeneficiarioApoderados(queryClient, beneficiarioId);
      }
    },
  });
}

export function useApoderadoEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoEdicionPatch) =>
      personaRequest(() => patchApoderadoEdicion(id, values)),
    onSuccess: () => invalidateApoderadoEdicion(queryClient, id),
  });
}
