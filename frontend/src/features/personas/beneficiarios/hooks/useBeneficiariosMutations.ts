import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createBeneficiarioAlta,
  createBeneficiarioConApoderadoExistente,
  deactivateBeneficiario,
  reactivateBeneficiario,
  patchBeneficiarioAsignacion,
  patchBeneficiarioEdicion,
  type BeneficiarioAltaPayload,
  type BeneficiarioAsignacion,
  type BeneficiarioEdicionPatch,
  type BeneficiarioDeactivationPayload,
  type BeneficiarioExistenteAltaPayload,
} from "../../../../api/personasApi";
import { personaRequest } from "../../common/personaRequest";
import {
  invalidateBeneficiarioAlta,
  invalidateBeneficiarioAsignacion,
  invalidateBeneficiarioExistenteAlta,
  invalidateBeneficiarioDeactivation,
  invalidatePersonaScopes,
} from "../../personasInvalidations";

export function useBeneficiarioAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioAltaPayload) =>
      personaRequest(() => createBeneficiarioAlta(values)),
    onSuccess: (result) => {
      invalidateBeneficiarioAlta(queryClient);
      return result;
    },
  });
}

export function useBeneficiarioExistenteAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioExistenteAltaPayload) =>
      personaRequest(() => createBeneficiarioConApoderadoExistente(values)),
    onSuccess: (result) => {
      invalidateBeneficiarioExistenteAlta(queryClient);
      return result;
    },
  });
}

export function useBeneficiarioEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioEdicionPatch) =>
      personaRequest(() => patchBeneficiarioEdicion(id, values)),
    onSuccess: () => invalidatePersonaScopes(queryClient, { beneficiarioId: id }),
  });
}

export function useAsignacionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioAsignacion) =>
      personaRequest(() => patchBeneficiarioAsignacion(id, values)),
    onSuccess: () => invalidateBeneficiarioAsignacion(queryClient, id),
  });
}

export function useBeneficiarioDeactivationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioDeactivationPayload) =>
      personaRequest(() => deactivateBeneficiario(id, values)),
    onSuccess: () => invalidateBeneficiarioDeactivation(queryClient, id),
  });
}

export function useBeneficiarioReactivationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => personaRequest(() => reactivateBeneficiario(id)),
    onSuccess: () => invalidateBeneficiarioDeactivation(queryClient, id),
  });
}
