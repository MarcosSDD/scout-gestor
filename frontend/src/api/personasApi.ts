import { httpClient } from "./httpClient";
import { downloadPrivateFile } from "./privateFileApi";
import type { ApiSuccess, DetailMeta, PaginatedMeta } from "./types";
import type { RolUnidad } from "./unidadesApi";

type ListQueryParams = { page?: number; search?: string; estado?: string };
type CardQueryParams = { include_card_meta?: boolean };
export type PersonaCardMeta = {
  foto_disponible: boolean;
  can_download_photo: boolean;
};
export type PersonasCardListMeta = PaginatedMeta & {
  cards?: Record<string, PersonaCardMeta>;
  permissions?: { can_create?: boolean };
};

export type PersonaListItem = {
  id: number;
  nombre_completo: string;
  estado: string;
};
export type AdultoListItem = {
  id: number;
  persona: number;
  persona_nombre: string;
  persona_estado: string;
  rol_principal: string;
  /** Optional while API deployments transition to the display contract. */
  rol_principal_display?: string;
  certificado_vigencia_hasta: string | null;
  certificado_vigente: boolean;
  activo?: boolean;
};
export type BeneficiarioListItem = {
  id: number;
  persona: number;
  persona_nombre: string;
  persona_estado: string;
  rama_actual: number | null;
  rama_nombre: string | null;
  unidad: number | null;
  unidad_nombre: string | null;
  grupo: number | null;
  grupo_nombre: string | null;
  fecha_ingreso: string;
  /** Optional while API deployments transition to lifecycle list metadata. */
  activo?: boolean;
};
export type ApoderadoListItem = {
  id: number;
  persona: number;
  persona_nombre: string;
  persona_estado: string;
  es_miembro_comite: boolean;
  rol_comite: string;
  activo?: boolean;
  activo_contextual?: boolean;
};
export type ApoderadoBeneficiarioListItem = {
  id: number;
  apoderado: number;
  apoderado_persona_nombre: string;
  beneficiario: number;
  beneficiario_persona_nombre: string;
  beneficiario_persona_estado?: string;
  beneficiario_unidad_nombre?: string | null;
  beneficiario_rama_nombre?: string | null;
  parentesco: "PADRE" | "MADRE" | "TUTOR" | "ABUELO" | "OTRO";
  autoriza_salidas_terreno: boolean;
  fecha_autorizacion: string | null;
  can_manage?: boolean;
  can_unlink?: boolean;
};
export type ApoderadoBeneficiarioPayload = {
  apoderado: number;
  beneficiario: number;
  parentesco: ApoderadoBeneficiarioListItem["parentesco"];
  autoriza_salidas_terreno: boolean;
  fecha_autorizacion?: string;
};

/** Detail contracts intentionally leave sensitive fields optional: their presence is actor-scoped. */
export type PersonaDetail = {
  id: number;
  nombres?: string;
  nombre_social?: string | null;
  apellidos?: string;
  estado?: string;
  rut?: string;
  fecha_nacimiento?: string;
  sexo?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  foto_disponible?: boolean;
  portada_disponible?: boolean;
  updated_at?: string;
  vinculaciones?: Array<{
    grupo: string;
    rama: string;
    rol: string;
    unidad: string;
    cargo: string | null;
  }> | null;
};
export type AdultoDetail = {
  id: number;
  persona: PersonaDetail;
  rol_principal?: string;
  certificado_vigencia_hasta?: string | null;
  certificado_vigente?: boolean;
  certificado_disponible?: boolean;
  activo?: boolean;
  fecha_baja?: string | null;
  motivo_baja?: string;
  fecha_reactivacion?: string | null;
  motivo_reactivacion?: string;
};
/** The adult profile endpoint intentionally accepts only profile-owned data. */
export type AdultoPatch = Partial<
  Pick<AdultoDetail, "rol_principal">
>;
/**
 * Contract for the atomic adult edit endpoint. `foto` is transported as a
 * multipart part while the entity sections retain their JSON shape.
 */
export type AdultoEdicion = {
  persona?: Pick<
    PersonaDetail,
    | "rut"
    | "nombres"
    | "nombre_social"
    | "apellidos"
    | "fecha_nacimiento"
    | "sexo"
    | "direccion"
    | "telefono"
    | "email"
  >;
  adulto?: Pick<AdultoDetail, "rol_principal">;
  asignacion?: {
    unidad?: number;
    rol?: RolUnidad;
  };
  asignaciones?: Array<{
    id: number;
    unidad: number;
    unidad_nombre: string;
    rol: RolUnidad;
  }>;
};
export type AdultoEdicionPatch = {
  persona?: Partial<NonNullable<AdultoEdicion["persona"]>>;
  adulto?: Partial<NonNullable<AdultoEdicion["adulto"]>>;
  asignacion?: { unidad: number; rol: RolUnidad };
  asignaciones?: Array<{ id: number; rol: RolUnidad }>;
  foto?: File;
  portada?: File;
  restaurar_foto?: boolean;
  restaurar_portada?: boolean;
};
export type BeneficiarioDetail = {
  id: number;
  persona: PersonaDetail;
  rama_actual?: number | null;
  rama_nombre?: string | null;
  unidad?: number | null;
  unidad_nombre?: string | null;
  grupo_nombre?: string | null;
  fecha_ingreso?: string;
  activo?: boolean;
  registros_progresion_recientes?: RegistroProgresion[];
};
export type AreaDesarrollo = {
  id: number;
  codigo: string;
  nombre: string;
  definicion: string;
  personaje_simbolo: string;
  lema: string;
};
export type RegistroProgresion = {
  id: number;
  beneficiario: number;
  ciclo: number | null;
  ciclo_resumen: CicloResumen | null;
  fecha: string;
  tipo: "INICIO_CICLO" | "DURANTE_CICLO" | "FINAL_CICLO";
  texto: string;
  areas: AreaDesarrollo[];
};
export type CicloResumen = {
  id: number;
  enfasis: string;
  fecha_inicio: string;
  fecha_termino: string;
};
export type PersonaPatch = Partial<
  Omit<PersonaDetail, "id" | "foto_disponible" | "portada_disponible">
> & { foto?: File; portada?: File; restaurar_foto?: boolean; restaurar_portada?: boolean };
export type BeneficiarioPatch = { fecha_ingreso?: string };
export type BeneficiarioEdicion = {
  persona?: Pick<
    PersonaDetail,
    | "rut"
    | "nombres"
    | "nombre_social"
    | "apellidos"
    | "fecha_nacimiento"
    | "sexo"
    | "direccion"
    | "telefono"
    | "email"
  >;
  beneficiario?: {
    fecha_ingreso?: string;
  };
  unidades_disponibles?: Array<{
    id: number;
    nombre: string;
    rama: { id: number; nombre: string };
  }>;
  contexto?: {
    rama: { id: number | null; nombre: string | null };
    unidad: { id: number | null; nombre: string | null };
  };
};
export type BeneficiarioEdicionPatch = {
  persona?: Pick<
    PersonaDetail,
    | "rut"
    | "nombres"
    | "nombre_social"
    | "apellidos"
    | "fecha_nacimiento"
    | "sexo"
    | "direccion"
    | "telefono"
    | "email"
  >;
  beneficiario?: { fecha_ingreso?: string; unidad?: number };
  foto?: File;
  portada?: File;
  restaurar_foto?: boolean;
  restaurar_portada?: boolean;
};
export type BeneficiarioAsignacion = { unidad: number; rama_actual?: number };
export type BeneficiarioDeactivationPayload = { motivo_baja: string };
export type CertificadoPatch = {
  certificado_vigencia_hasta?: string;
  certificado_inhabilidades?: File;
};
export type ProgresionPayload = {
  beneficiario: number;
  fecha: string;
  tipo: RegistroProgresion["tipo"];
  texto: string;
  areas: number[];
  confirmar_sin_ciclo?: boolean;
};
export type ApoderadoDetail = {
  id: number;
  persona: PersonaDetail;
  es_miembro_comite?: boolean;
  rol_comite?: string;
  activo?: boolean;
};
export type ApoderadoEdicionRelacion = {
  /** Existing relation identifier, used solely to target a permitted update. */
  id: number;
  beneficiario: {
    id: number;
    nombres: string;
    apellidos: string;
    unidad_nombre?: string | null;
    rama_nombre?: string | null;
  };
  parentesco: "PADRE" | "MADRE" | "TUTOR" | "ABUELO" | "OTRO";
  autoriza_salidas_terreno: boolean;
  fecha_autorizacion: string | null;
};
type ApoderadoEdicionRelacionApi = Omit<ApoderadoEdicionRelacion, "beneficiario"> & {
  beneficiario: {
    id: number;
    persona: { nombres: string; apellidos: string };
    unidad?: { nombre: string; rama?: { nombre: string } } | null;
  };
};
type ApoderadoEdicionApi = Omit<ApoderadoEdicion, "relaciones"> & {
  relaciones: ApoderadoEdicionRelacionApi[];
};
export type ApoderadoEdicion = {
  persona: Partial<
    Pick<
      PersonaDetail,
      | "rut"
      | "nombres"
      | "apellidos"
      | "fecha_nacimiento"
      | "sexo"
      | "direccion"
      | "telefono"
      | "email"
    >
  >;
  relaciones: ApoderadoEdicionRelacion[];
};
export type ApoderadoEdicionPatch = {
  persona?: Partial<ApoderadoEdicion["persona"]>;
  relaciones?: Array<
    { id: number } & Partial<
      Pick<
        ApoderadoEdicionRelacion,
        "parentesco" | "autoriza_salidas_terreno" | "fecha_autorizacion"
      >
    >
  >;
};

/** Atomic VS-01 payload. IDs belonging to Persona, user or existing profiles are intentionally absent. */
export type BeneficiarioAltaPayload = {
  unidad: number;
  beneficiario: {
    rut: string;
    nombres: string;
    apellidos: string;
    fecha_nacimiento: string;
    sexo: "M" | "F" | "NB" | "OT";
    fecha_ingreso: string;
    direccion: string;
    telefono: string;
    email?: string;
    foto?: File;
    portada?: File;
  };
  apoderado: {
    rut: string;
    nombres: string;
    apellidos: string;
    fecha_nacimiento: string;
    sexo: "M" | "F" | "NB" | "OT";
    direccion: string;
    telefono: string;
    email?: string;
  };
  parentesco: "PADRE" | "MADRE" | "TUTOR" | "ABUELO" | "OTRO";
  autoriza_salidas_terreno: boolean;
  fecha_autorizacion?: string;
};
export type BeneficiarioAltaResult = {
  beneficiario: { id: number; persona: number };
  apoderado: { id: number; persona: number };
  apoderado_beneficiario: { id: number };
  unidad: number;
  rama_actual: number;
};
export type BeneficiarioAltaMeta = {
  warnings?: { code: string; message: string }[];
};
export type ApoderadoAltaOption = {
  id: number;
  nombre_completo: string;
};
export type BeneficiarioExistenteAltaPayload = {
  unidad: number;
  beneficiario: Omit<BeneficiarioAltaPayload["beneficiario"], "unidad">;
  apoderado: number;
  parentesco: BeneficiarioAltaPayload["parentesco"];
  autoriza_salidas_terreno: boolean;
  fecha_autorizacion?: string;
};
export type BeneficiarioExistenteAltaResult = BeneficiarioAltaResult;
export type BeneficiarioAltaApoderadoOption = {
  id: number;
  nombre_completo: string;
};
export type ApoderadoAltaPayload = {
  apoderado: {
    rut: string;
    nombres: string;
    apellidos: string;
    fecha_nacimiento: string;
    sexo: "M" | "F" | "NB" | "OT";
    direccion: string;
    telefono: string;
    email?: string;
  };
  relaciones: Array<{
    beneficiario: number;
    parentesco: "PADRE" | "MADRE" | "TUTOR" | "ABUELO" | "OTRO";
    autoriza_salidas_terreno: boolean;
    fecha_autorizacion?: string;
  }>;
};
export type ApoderadoAltaResult = {
  apoderado: { id: number; persona: number };
  apoderado_beneficiarios: Array<{ id: number; beneficiario: number }>;
};

export type AdultoAltaPayload = {
  unidad: number;
  rol_unidad: RolUnidad;
  rut: string;
  nombres: string;
  apellidos: string;
  fecha_nacimiento: string;
  sexo: "M" | "F";
  direccion: string;
  telefono: string;
  email?: string;
  certificado_inhabilidades?: File;
  certificado_vigencia_hasta?: string;
  enviar_invitacion?: boolean;
};
export type AdultoAltaResult = {
  adulto: { id: number; persona: number };
  asignacion: { id: number; unidad: number; rol: RolUnidad };
};

export type PersonasQueryParams = ListQueryParams;
export type AdultosQueryParams = ListQueryParams & CardQueryParams & {
  rol_principal?: string;
  certificado_vigente?: string;
  unidad_id?: number;
  grupo_id?: number;
};
export type BeneficiariosQueryParams = ListQueryParams & CardQueryParams & {
  unidad_id?: number;
  rama_id?: number;
  grupo_id?: number;
  sin_subgrupo?: boolean;
};
export type ApoderadosQueryParams = ListQueryParams & CardQueryParams & {
  es_miembro_comite?: string;
  beneficiario_id?: number;
  unidad_id?: number;
  grupo_id?: number;
};

type ListResponse<T, M = PaginatedMeta> = ApiSuccess<T[], M>;

async function getList<T, M = PaginatedMeta>(
  path: string,
  params?: object,
): Promise<ListResponse<T, M>> {
  const { data } = await httpClient.get<ListResponse<T, M>>(path, { params });
  return data;
}

export const getPersonas = (params?: PersonasQueryParams) =>
  getList<PersonaListItem>("/personas/", params);
export const getAdultos = (params?: AdultosQueryParams) =>
  getList<AdultoListItem, PersonasCardListMeta>("/personas/adultos/", params);
export const getBeneficiarios = (params?: BeneficiariosQueryParams) =>
  getList<BeneficiarioListItem, PersonasCardListMeta>("/personas/beneficiarios/", params);
export const getApoderados = (params?: ApoderadosQueryParams) =>
  getList<ApoderadoListItem, PersonasCardListMeta>("/personas/apoderados/", params);
export const getApoderadosBeneficiario = (beneficiarioId: number) =>
  getList<ApoderadoBeneficiarioListItem>("/personas/apoderados-beneficiarios/", {
    beneficiario_id: beneficiarioId,
  });
export const getApoderadoBeneficiarios = (apoderadoId: number, page = 1) =>
  getList<ApoderadoBeneficiarioListItem>("/personas/apoderados-beneficiarios/", {
    apoderado_id: apoderadoId,
    page,
  });
export async function createApoderadoBeneficiario(payload: ApoderadoBeneficiarioPayload) {
  const { data } = await httpClient.post<ApiSuccess<ApoderadoBeneficiarioListItem>>(
    "/personas/apoderados-beneficiarios/", payload,
  );
  return data;
}
export async function bajaApoderadoBeneficiario(id: number, motivo_baja: string) {
  const { data } = await httpClient.patch<ApiSuccess<ApoderadoBeneficiarioListItem>>(
    `/personas/apoderados-beneficiarios/${id}/`, { activo: false, motivo_baja },
  );
  return data;
}
export async function deactivateApoderadoInUnit(
  id: number,
  payload: { unidad_id: number; motivo_baja: string },
) {
  const { data } = await httpClient.post<ApiSuccess<ApoderadoDetail>>(
    `/personas/apoderados/${id}/baja/`, payload,
  );
  return data;
}

async function getDetail<T>(path: string): Promise<ApiSuccess<T, DetailMeta>> {
  const { data } = await httpClient.get<ApiSuccess<T, DetailMeta>>(path);
  return data;
}

export const getPersona = (id: number) =>
  getDetail<PersonaDetail>(`/personas/${id}/`);
export const getAdulto = (id: number) =>
  getDetail<AdultoDetail>(`/personas/adultos/${id}/`);

export async function deactivateAdulto(id: number, motivo_baja: string) {
  const { data } = await httpClient.post<ApiSuccess<AdultoDetail>>(
    `/personas/adultos/${id}/baja/`, { motivo_baja },
  );
  return data;
}
export async function reactivateAdulto(id: number, motivo_reactivacion: string) {
  const { data } = await httpClient.post<ApiSuccess<AdultoDetail>>(
    `/personas/adultos/${id}/reactivacion/`, { motivo_reactivacion },
  );
  return data;
}
export const getAdultoEdicion = (id: number) =>
  getDetail<AdultoEdicion>(`/personas/adultos/${id}/edicion/`);
export const getBeneficiario = (id: number) =>
  getDetail<BeneficiarioDetail>(`/personas/beneficiarios/${id}/`);
export const getBeneficiarioEdicion = (id: number) =>
  getDetail<BeneficiarioEdicion>(`/personas/beneficiarios/${id}/edicion/`);
export async function deactivateBeneficiario(
  id: number,
  payload: BeneficiarioDeactivationPayload,
) {
  const { data } = await httpClient.post<ApiSuccess<BeneficiarioDetail>>(
    `/personas/beneficiarios/${id}/baja/`,
    payload,
  );
  return data;
}
export async function reactivateBeneficiario(id: number) {
  const { data } = await httpClient.post<ApiSuccess<BeneficiarioDetail>>(
    `/personas/beneficiarios/${id}/reactivacion/`,
  );
  return data;
}
export const getApoderado = (id: number) =>
  getDetail<ApoderadoDetail>(`/personas/apoderados/${id}/`);
export async function getApoderadoEdicion(id: number): Promise<ApiSuccess<ApoderadoEdicion, DetailMeta>> {
  const response = await getDetail<ApoderadoEdicionApi>(`/personas/apoderados/${id}/edicion/`);
  return {
    ...response,
    data: {
      ...response.data,
      relaciones: response.data.relaciones.map((relation) => ({
        ...relation,
        beneficiario: {
          id: relation.beneficiario.id,
          nombres: relation.beneficiario.persona.nombres,
          apellidos: relation.beneficiario.persona.apellidos,
          unidad_nombre: relation.beneficiario.unidad?.nombre ?? null,
          rama_nombre: relation.beneficiario.unidad?.rama?.nombre ?? null,
        },
      })),
    },
  };
}

export async function createBeneficiarioAlta(payload: BeneficiarioAltaPayload) {
  const { foto, portada, ...beneficiario } = payload.beneficiario;
  if (foto || portada) {
    const form = new FormData();
    form.append("unidad", String(payload.unidad));
    form.append("beneficiario", JSON.stringify(beneficiario));
    form.append("apoderado", JSON.stringify(payload.apoderado));
    form.append("parentesco", payload.parentesco);
    form.append("autoriza_salidas_terreno", String(payload.autoriza_salidas_terreno));
    if (payload.fecha_autorizacion) form.append("fecha_autorizacion", payload.fecha_autorizacion);
    if (foto) form.append("foto", foto);
    if (portada) form.append("portada", portada);
    const { data } = await httpClient.post<ApiSuccess<BeneficiarioAltaResult, BeneficiarioAltaMeta>>(
      "/personas/altas/beneficiario/", form,
    );
    return data;
  }
  const { data } = await httpClient.post<
    ApiSuccess<BeneficiarioAltaResult, BeneficiarioAltaMeta>
  >("/personas/altas/beneficiario/", payload);
  return data;
}

export async function getApoderadosAlta(params: {
  unidad_id: number;
  search?: string;
  page?: number;
}) {
  const { data } = await httpClient.get<
    ApiSuccess<ApoderadoAltaOption[], PaginatedMeta>
  >("/personas/opciones/apoderados-alta/", { params });
  return data;
}

export async function createBeneficiarioConApoderadoExistente(
  payload: BeneficiarioExistenteAltaPayload,
) {
  const { foto, portada, ...beneficiario } = payload.beneficiario;
  if (foto || portada) {
    const form = new FormData();
    form.append("unidad", String(payload.unidad));
    form.append("beneficiario", JSON.stringify(beneficiario));
    form.append("apoderado", String(payload.apoderado));
    form.append("parentesco", payload.parentesco);
    form.append("autoriza_salidas_terreno", String(payload.autoriza_salidas_terreno));
    if (payload.fecha_autorizacion) form.append("fecha_autorizacion", payload.fecha_autorizacion);
    if (foto) form.append("foto", foto);
    if (portada) form.append("portada", portada);
    const { data } = await httpClient.post<ApiSuccess<BeneficiarioExistenteAltaResult, BeneficiarioAltaMeta>>(
      "/personas/altas/beneficiario/apoderado-existente/", form,
    );
    return data;
  }
  const { data } = await httpClient.post<
    ApiSuccess<BeneficiarioExistenteAltaResult, BeneficiarioAltaMeta>
  >("/personas/altas/beneficiario/apoderado-existente/", payload);
  return data;
}
export async function getBeneficiariosAltaApoderado(params: {
  search?: string;
  page?: number;
}) {
  const { data } = await httpClient.get<
    ApiSuccess<BeneficiarioAltaApoderadoOption[], PaginatedMeta>
  >("/personas/opciones/beneficiarios-alta-apoderado/", { params });
  return data;
}
export async function createApoderadoAlta(payload: ApoderadoAltaPayload) {
  const { data } = await httpClient.post<ApiSuccess<ApoderadoAltaResult>>(
    "/personas/altas/apoderado/",
    payload,
  );
  return data;
}

/** Composed adult alta (VS-06): strict flat multipart because of the certificate file. */
export async function createAdultoAlta(payload: AdultoAltaPayload) {
  const { data } = await httpClient.post<ApiSuccess<AdultoAltaResult>>(
    "/personas/altas/adulto/",
    asFormData(payload as unknown as Record<string, unknown>),
  );
  return data;
}

export async function sendAdultoInvitation(id: number) {
  const { data } = await httpClient.post<ApiSuccess<{ delivery_status: "PENDIENTE" | "ENVIADA" | "ERROR" }>>(
    `/personas/adultos/${id}/invitacion/`,
  );
  return data;
}

function asFormData(values: Record<string, unknown>) {
  const form = new FormData();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "")
      form.append(key, value instanceof File ? value : String(value));
  });
  return form;
}
function asSectionsFormData(values: Record<string, unknown>, fileFields: readonly string[]) {
  const form = new FormData();
  Object.entries(values).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (fileFields.includes(key)) {
      if (value instanceof File) form.append(key, value);
      return;
    }
    if (typeof value === "object") form.append(key, JSON.stringify(value));
    else form.append(key, String(value));
  });
  return form;
}
async function patch<T>(path: string, payload: unknown, multipart = false) {
  const { data } = await httpClient.patch<ApiSuccess<T, DetailMeta>>(
    path,
    multipart
      ? payload instanceof FormData
        ? payload
        : asFormData(payload as Record<string, unknown>)
      : payload,
  );
  return data;
}
export const patchPersona = (id: number, payload: PersonaPatch) =>
  patch<PersonaDetail>(
    `/personas/${id}/`,
    payload,
    payload.foto instanceof File || payload.portada instanceof File || Boolean(payload.restaurar_foto) || Boolean(payload.restaurar_portada),
  );
export const patchBeneficiarioEdicion = (
  id: number,
  payload: BeneficiarioEdicionPatch,
) => {
  const multipart = Boolean(payload.foto || payload.portada || payload.restaurar_foto || payload.restaurar_portada);
  return patch<BeneficiarioEdicion>(
    `/personas/beneficiarios/${id}/edicion/`,
    multipart ? asSectionsFormData(payload, ["foto", "portada"]) : payload,
    multipart,
  );
};
export const patchAdulto = (id: number, payload: AdultoPatch) =>
  patch<AdultoDetail>(`/personas/adultos/${id}/`, payload);
export async function patchAdultoEdicion(
  id: number,
  payload: AdultoEdicionPatch,
) {
  const { foto, portada, restaurar_foto, restaurar_portada, ...sections } = payload;
  if (!foto && !portada && !restaurar_foto && !restaurar_portada)
    return patch<AdultoEdicion>(`/personas/adultos/${id}/edicion/`, sections);

  const form = new FormData();
  Object.entries(sections).forEach(([key, value]) => {
    if (value !== undefined) form.append(key, JSON.stringify(value));
  });
  if (foto) form.append("foto", foto);
  if (portada) form.append("portada", portada);
  if (restaurar_foto) form.append("restaurar_foto", "true");
  if (restaurar_portada) form.append("restaurar_portada", "true");
  const { data } = await httpClient.patch<ApiSuccess<AdultoEdicion, DetailMeta>>(
    `/personas/adultos/${id}/edicion/`,
    form,
  );
  return data;
}
export const patchApoderadoEdicion = (
  id: number,
  payload: ApoderadoEdicionPatch,
) => patch<ApoderadoEdicion>(`/personas/apoderados/${id}/edicion/`, payload);
export const patchBeneficiarioAsignacion = (
  id: number,
  payload: BeneficiarioAsignacion,
) =>
  patch<BeneficiarioDetail>(
    `/personas/beneficiarios/${id}/asignacion/`,
    payload,
  );
export const downloadPrivateCertificate = (id: number) =>
  downloadPrivateFile(`/personas/adultos/${id}/certificado/`);
export const patchCertificado = (id: number, payload: CertificadoPatch) =>
  patch<AdultoDetail>(
    `/personas/adultos/${id}/certificado/`,
    payload,
    payload.certificado_inhabilidades instanceof File,
  );
export async function getAreasDesarrollo() {
  const { data } = await httpClient.get<ApiSuccess<AreaDesarrollo[]>>(
    "/personas/areas-desarrollo/",
  );
  return data;
}
export type ProgresionesQueryParams = {
  beneficiario_id?: number;
  page?: number;
  page_size?: number;
};

export async function getProgresiones(params: ProgresionesQueryParams = {}) {
  return getList<RegistroProgresion>("/personas/progresiones/", params);
}
export const getProgresion = (id: number) =>
  getDetail<RegistroProgresion>(`/personas/progresiones/${id}/`);
export async function createProgresion(payload: ProgresionPayload) {
  const { data } = await httpClient.post<ApiSuccess<RegistroProgresion>>(
    "/personas/progresiones/",
    payload,
  );
  return data;
}
export const patchProgresion = (
  id: number,
  payload: Partial<ProgresionPayload>,
) => patch<RegistroProgresion>(`/personas/progresiones/${id}/`, payload);
