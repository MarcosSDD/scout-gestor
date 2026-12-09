import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createAdultoAlta,
  deactivateAdulto,
  reactivateAdulto,
  patchAdulto,
  patchAdultoEdicion,
  patchCertificado,
  sendAdultoInvitation,
  type AdultoAltaPayload,
  type AdultoEdicionPatch,
  type AdultoPatch,
  type CertificadoPatch,
} from "../../../../api/personasApi";
import { personaRequest } from "../../common/personaRequest";
import { unidadesQueryKeys } from "../../../unidades/unidadesQueryKeys";
import { gruposQueryKeys } from "../../../grupos/gruposQueryKeys";
import { dashboardQueryKeys } from "../../../dashboard/dashboardQueryKeys";
import {
  invalidateAdultoAlta,
  invalidateAdultoEdicion,
  invalidateAdultoInvitation,
  invalidatePersonaScopes,
} from "../../personasInvalidations";

export function useAdultoAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoAltaPayload) =>
      personaRequest(() => createAdultoAlta(values)),
    onSuccess: () => invalidateAdultoAlta(queryClient),
  });
}

export function useAdultoMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoPatch) =>
      personaRequest(() => patchAdulto(id, values)),
    onSuccess: () => invalidatePersonaScopes(queryClient, { adultoId: id }),
  });
}

export function useAdultoDeactivationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (motivoBaja: string) =>
      personaRequest(() => deactivateAdulto(id, motivoBaja)),
    onSuccess: () => invalidatePersonaScopes(queryClient, { adultoId: id }),
  });
}

export function useAdultoReactivationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (motivoReactivacion: string) =>
      personaRequest(() => reactivateAdulto(id, motivoReactivacion)),
    onSuccess: () => Promise.all([
      invalidatePersonaScopes(queryClient, { adultoId: id }),
      queryClient.invalidateQueries({ queryKey: unidadesQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: gruposQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all }),
    ]),
  });
}

export function useSendAdultoInvitationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => personaRequest(() => sendAdultoInvitation(id)),
    onSuccess: () => invalidateAdultoInvitation(queryClient, id),
  });
}

export function useAdultoEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoEdicionPatch) =>
      personaRequest(() => patchAdultoEdicion(id, values)),
    onSuccess: () => invalidateAdultoEdicion(queryClient, id),
  });
}

export function useCertificadoMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: CertificadoPatch) =>
      personaRequest(() => patchCertificado(id, values)),
    onSuccess: () => invalidatePersonaScopes(queryClient, { adultoId: id }),
  });
}
