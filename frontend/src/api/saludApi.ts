import { httpClient } from "./httpClient";
import type { ApiSuccess, PaginatedMeta } from "./types";

export type FichaMedicaListItem = {
  id: number;
  schema_version: string;
  fecha_llenado: string;
  created_at: string;
  updated_at: string;
};

export type FichaMedica = FichaMedicaListItem & {
  datos: Record<string, unknown>;
  snapshot: {
    persona: { id: number; rut: string; nombres: string; apellidos: string; nombre_social: string | null; fecha_nacimiento: string; edad: number };
    beneficiario_id: number;
    organizacion: { unidad_nombre: string; rama_nombre: string; grupo_nombre: string; zona: string; distrito: string };
  };
  declaracion_version: string;
  declaracion_aceptada: boolean;
  declarante_nombre: string;
  declarante_relacion: string;
  declarante_telefono: string;
  responsable_unidad_nombre: string;
};

export type FichaMedicaPayload = Pick<FichaMedica, "fecha_llenado" | "datos" | "declaracion_version" | "declaracion_aceptada" | "declarante_nombre" | "declarante_relacion" | "declarante_telefono" | "responsable_unidad_nombre" | "schema_version">;

export type FichaMedicaAdjunto = {
  id: number;
  tipo: "SEGURO" | "RECETA" | "CARNET_CONTROL" | "OTRO";
  nombre_original: string;
  tamano: number;
  mime_type: string;
  created_at: string;
};

export async function listFichasMedicas(beneficiarioId: number, page = 1, signal?: AbortSignal) {
  const { data } = await httpClient.get<ApiSuccess<FichaMedicaListItem[], PaginatedMeta>>(
    `/salud/beneficiarios/${beneficiarioId}/fichas-medicas/`, { params: { page }, signal },
  );
  return data;
}

export async function getFichaMedica(fichaId: number, signal?: AbortSignal) {
  const { data } = await httpClient.get<ApiSuccess<FichaMedica>>(`/salud/fichas-medicas/${fichaId}/`, { signal });
  return data;
}

export async function createFichaMedica(beneficiarioId: number, payload: FichaMedicaPayload) {
  const { data } = await httpClient.post<ApiSuccess<FichaMedica>>(`/salud/beneficiarios/${beneficiarioId}/fichas-medicas/`, payload);
  return data;
}

export async function updateFichaMedica(fichaId: number, payload: Omit<FichaMedicaPayload, "fecha_llenado"> & { version: string }) {
  const { data } = await httpClient.patch<ApiSuccess<FichaMedica>>(`/salud/fichas-medicas/${fichaId}/`, payload);
  return data;
}

export async function listFichaMedicaAdjuntos(fichaId: number, page = 1, signal?: AbortSignal) {
  const { data } = await httpClient.get<ApiSuccess<FichaMedicaAdjunto[], PaginatedMeta>>(
    `/salud/fichas-medicas/${fichaId}/adjuntos/`, { params: { page }, signal },
  );
  return data;
}

export async function uploadFichaMedicaAdjunto(fichaId: number, tipo: FichaMedicaAdjunto["tipo"], archivo: File) {
  const form = new FormData();
  form.append("tipo", tipo);
  form.append("archivo", archivo);
  const { data } = await httpClient.post<ApiSuccess<FichaMedicaAdjunto>>(
    `/salud/fichas-medicas/${fichaId}/adjuntos/`, form,
  );
  return data;
}
