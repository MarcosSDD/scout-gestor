import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toApiError } from "../../api/errors";
import { getRamas } from "../../api/catalogosApi";
import { getUnidades } from "../../api/unidadesApi";
import {
  createProgresion,
  createBeneficiarioAlta,
  createBeneficiarioConApoderadoExistente,
  createApoderadoAlta,
  createAdultoAlta,
  createApoderadoBeneficiario,
  bajaApoderadoBeneficiario,
  getAreasDesarrollo,
  getProgresion,
  getProgresiones,
  patchBeneficiarioEdicion,
  patchApoderadoEdicion,
  patchAdulto,
  patchAdultoEdicion,
  patchBeneficiarioAsignacion,
  patchCertificado,
  patchPersona,
  patchProgresion,
  sendAdultoInvitation,
  type BeneficiarioAsignacion,
  type BeneficiarioEdicionPatch,
  type ApoderadoEdicionPatch,
  type CertificadoPatch,
  type PersonaPatch,
  type ProgresionPayload,
  type BeneficiarioAltaPayload,
  type BeneficiarioExistenteAltaPayload,
  type ApoderadoAltaPayload,
  type AdultoAltaPayload,
  type AdultoPatch,
  type AdultoEdicionPatch,
  type ApoderadoBeneficiarioPayload,
} from "../../api/personasApi";
import { personasQueryKeys } from "./personasQueryKeys";
import { unidadesQueryKeys } from "../unidades/unidadesQueryKeys";

const request = async <T>(fn: () => Promise<T>) => {
  try {
    return await fn();
  } catch (error) {
    throw toApiError(error);
  }
};
function invalidarPersona(
  queryClient: ReturnType<typeof useQueryClient>,
  personaId?: number,
  beneficiarioId?: number,
  adultoId?: number,
) {
  if (personaId)
    void queryClient.invalidateQueries({
      queryKey: personasQueryKeys.persona(personaId),
    });
  if (beneficiarioId)
    void queryClient.invalidateQueries({
      queryKey: personasQueryKeys.beneficiario(beneficiarioId),
    });
  if (beneficiarioId)
    void queryClient.invalidateQueries({
      queryKey: personasQueryKeys.beneficiarioEdicion(beneficiarioId),
    });
  if (adultoId)
    void queryClient.invalidateQueries({
      queryKey: personasQueryKeys.adulto(adultoId),
    });
  void queryClient.invalidateQueries({ queryKey: ["personas"] });
}
export function usePersonaMutation(personaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: PersonaPatch) =>
      request(() => patchPersona(personaId, values)),
    onSuccess: () => invalidarPersona(queryClient, personaId),
  });
}
export function useBeneficiarioAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioAltaPayload) =>
      request(() => createBeneficiarioAlta(values)),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
      void queryClient.invalidateQueries({ queryKey: ["unidades"] });
      void queryClient.invalidateQueries({ queryKey: personasQueryKeys.altaUnidades });
      return result;
    },
  });
}
export function useBeneficiarioExistenteAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioExistenteAltaPayload) =>
      request(() => createBeneficiarioConApoderadoExistente(values)),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
      void queryClient.invalidateQueries({ queryKey: ["unidades"] });
      return result;
    },
  });
}
export function useApoderadoAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoAltaPayload) => request(() => createApoderadoAlta(values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useApoderadoBeneficiarioMutation(beneficiarioId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoBeneficiarioPayload) =>
      request(() => createApoderadoBeneficiario(values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: personasQueryKeys.apoderadosBeneficiario(beneficiarioId) });
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useApoderadoBeneficiariosMutation(apoderadoId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoBeneficiarioPayload) =>
      request(() => createApoderadoBeneficiario(values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["personas", "apoderados", apoderadoId, "beneficiarios"],
      });
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useBajaApoderadoBeneficiarioMutation(beneficiarioId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) =>
      request(() => bajaApoderadoBeneficiario(id, motivo)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: personasQueryKeys.apoderadosBeneficiario(beneficiarioId) });
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useAdultoAltaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoAltaPayload) => request(() => createAdultoAlta(values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["personas", "adultos"] });
      void queryClient.invalidateQueries({ queryKey: personasQueryKeys.altaAdultoUnidades });
      void queryClient.invalidateQueries({ queryKey: unidadesQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["grupos"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
export function useAdultoMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoPatch) => request(() => patchAdulto(id, values)),
    onSuccess: () => invalidarPersona(queryClient, undefined, undefined, id),
  });
}
export function useSendAdultoInvitationMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => request(() => sendAdultoInvitation(id)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: personasQueryKeys.adulto(id) });
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useAdultoEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdultoEdicionPatch) =>
      request(() => patchAdultoEdicion(id, values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: personasQueryKeys.adultoEdicion(id),
      });
      invalidarPersona(queryClient, undefined, undefined, id);
      void queryClient.invalidateQueries({ queryKey: unidadesQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["grupos"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
export function useBeneficiarioEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioEdicionPatch) =>
      request(() => patchBeneficiarioEdicion(id, values)),
    onSuccess: () => invalidarPersona(queryClient, undefined, id),
  });
}
export function useApoderadoEdicionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ApoderadoEdicionPatch) =>
      request(() => patchApoderadoEdicion(id, values)),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: personasQueryKeys.apoderadoEdicion(id),
      });
      void queryClient.invalidateQueries({
        queryKey: ["personas", "apoderados", "detail", id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["personas", "apoderados", id, "beneficiarios"],
      });
      void queryClient.invalidateQueries({ queryKey: ["personas"] });
    },
  });
}
export function useAsignacionMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: BeneficiarioAsignacion) =>
      request(() => patchBeneficiarioAsignacion(id, values)),
    onSuccess: () => {
      invalidarPersona(queryClient, undefined, id);
      void queryClient.invalidateQueries({ queryKey: ["unidades", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["grupos"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
export function useCertificadoMutation(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: CertificadoPatch) =>
      request(() => patchCertificado(id, values)),
    onSuccess: () => invalidarPersona(queryClient, undefined, undefined, id),
  });
}
export const useAreasDesarrolloQuery = () =>
  useQuery({
    queryKey: ["personas", "areas-desarrollo"],
    queryFn: () => request(getAreasDesarrollo),
  });
export const useRamasQuery = () =>
  useQuery({
    queryKey: personasQueryKeys.ramas,
    queryFn: () => request(() => getRamas({ activa: true })),
  });
/** Remote, paginated unit choices for beneficiary reassignment. */
export function useUnidadesSeleccionPageLoader(ramaId?: number) {
  const queryClient = useQueryClient();

  return useCallback(
    async (search: string, page: number) => {
      if (!ramaId) return { options: [], hasMore: false };
      const params = { rama_id: ramaId, estado: "ACTIVA", search, page };
      const result = await queryClient.fetchQuery({
        queryKey: unidadesQueryKeys.list(params),
        queryFn: () => request(() => getUnidades(params)),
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
export const useProgresionesQuery = (beneficiario: number) =>
  useQuery({
    queryKey: personasQueryKeys.progresiones(beneficiario),
    queryFn: () => request(() => getProgresiones({ beneficiario })),
    enabled: beneficiario > 0,
  });
export const useProgresionQuery = (id: number) =>
  useQuery({
    queryKey: personasQueryKeys.progresion(id),
    queryFn: () => request(() => getProgresion(id)),
    enabled: id > 0,
  });
export function useProgresionMutation(beneficiario: number, id?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ProgresionPayload) =>
      request(() =>
        id ? patchProgresion(id, values) : createProgresion(values),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: personasQueryKeys.progresiones(beneficiario),
      });
      if (id)
        void queryClient.invalidateQueries({
          queryKey: personasQueryKeys.progresion(id),
        });
      invalidarPersona(queryClient, undefined, beneficiario);
    },
  });
}
