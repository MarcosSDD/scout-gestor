import { httpClient } from "./httpClient";
import { toApiError } from "./errors";

function filenameFromDisposition(value?: string) {
  const encoded = value?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = value?.match(/filename="?([^";]+)"?/i)?.[1];
  try {
    return encoded ? decodeURIComponent(encoded) : plain;
  } catch {
    return plain;
  }
}

export async function downloadPrivatePhoto(personaId: number) {
  return downloadPrivateFile(`/personas/${personaId}/foto/`);
}
export async function downloadPrivatePersonaCover(personaId: number) {
  return downloadPrivateFile(`/personas/${personaId}/portada/`);
}
export async function downloadPrivateUnidadImage(
  unidadId: number,
  field: "logo" | "portada",
) {
  return downloadPrivateFile(`/unidades/${unidadId}/${field}/`);
}

export function downloadPrivateFichaMedicaAdjunto(fichaId: number, adjuntoId: number, signal?: AbortSignal) {
  return downloadPrivateFile(`/salud/fichas-medicas/${fichaId}/adjuntos/${adjuntoId}/descarga/`, signal);
}

export async function downloadPrivateFile(path: string, signal?: AbortSignal) {
  try {
    const response = await httpClient.get(path, { responseType: "blob", signal });
    return {
      url: URL.createObjectURL(response.data),
      filename: filenameFromDisposition(
        response.headers["content-disposition"],
      ),
    };
  } catch (error) {
    if (
      typeof Blob !== "undefined" &&
      (error as { response?: { data?: unknown } }).response?.data instanceof
        Blob
    ) {
      const response = (error as { response: { data: Blob } }).response;
      try {
        response.data = JSON.parse(await response.data.text());
      } catch {
        /* preserve the original error */
      }
    }
    throw toApiError(error);
  }
}

export function revokePrivateFile(url?: string | null) {
  if (url) URL.revokeObjectURL(url);
}
