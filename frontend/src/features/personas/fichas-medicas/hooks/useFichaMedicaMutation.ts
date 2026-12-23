import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createFichaMedica, updateFichaMedica, type FichaMedicaPayload } from "../../../../api/saludApi";
import { dashboardQueryKeys } from "../../../dashboard/dashboardQueryKeys";

export function useFichaMedicaMutation(beneficiarioId: number, fichaId?: number) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  async function save(payload: FichaMedicaPayload, version?: string) {
    if (pending) return null;
    setPending(true);
    try {
      if (!fichaId) {
        const result = await createFichaMedica(beneficiarioId, payload);
        void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
        return result;
      }
      if (!version) throw new Error("Falta la versión de la ficha.");
      const { fecha_llenado: _originalDate, ...editable } = payload;
      void _originalDate;
      return await updateFichaMedica(fichaId, { ...editable, version });
    } finally { setPending(false); }
  }
  return { pending, save };
}
