import { useMutation, useQueryClient } from "@tanstack/react-query";

import { patchPersona, type PersonaPatch } from "../../../../api/personasApi";
import { invalidatePersonaScopes } from "../../personasInvalidations";
import { personaRequest } from "../personaRequest";

export function usePersonaMutation(personaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: PersonaPatch) =>
      personaRequest(() => patchPersona(personaId, values)),
    onSuccess: () => invalidatePersonaScopes(queryClient, { personaId }),
  });
}
