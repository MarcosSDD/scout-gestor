import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  createProgresion,
  patchProgresion,
  type ProgresionPayload,
} from "../../../../api/personasApi";
import { personaRequest } from "../../common/personaRequest";
import { invalidateProgresion } from "../../personasInvalidations";

export function useProgresionMutation(beneficiario: number, id?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ProgresionPayload) =>
      personaRequest(() =>
        id ? patchProgresion(id, values) : createProgresion(values),
      ),
    onSuccess: () => invalidateProgresion(queryClient, beneficiario, id),
  });
}
