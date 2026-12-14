import { useState } from "react";
import { createFichaMedica, updateFichaMedica, type FichaMedicaPayload } from "../../../../api/saludApi";

export function useFichaMedicaMutation(beneficiarioId: number, fichaId?: number) {
  const [pending, setPending] = useState(false);
  async function save(payload: FichaMedicaPayload, version?: string) {
    if (pending) return null;
    setPending(true);
    try {
      if (!fichaId) return await createFichaMedica(beneficiarioId, payload);
      if (!version) throw new Error("Falta la versión de la ficha.");
      const { fecha_llenado: _originalDate, ...editable } = payload;
      void _originalDate;
      return await updateFichaMedica(fichaId, { ...editable, version });
    } finally { setPending(false); }
  }
  return { pending, save };
}
