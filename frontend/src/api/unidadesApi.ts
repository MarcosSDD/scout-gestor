import { httpClient } from "./httpClient";
import type { ApiSuccess, DetailMeta, PaginatedMeta } from "./types";

export type UnidadListItem = {
  id: number;
  grupo: number;
  grupo_nombre: string;
  rama: number;
  rama_nombre: string;
  nombre: string;
  tipo_composicion: string;
  estado: string;
  cupo_maximo: number | null;
  logo_disponible?: boolean;
  portada_disponible?: boolean;
};

export type UnidadesQueryParams = {
  page?: number;
  search?: string;
  estado?: string;
  grupo_id?: number;
  rama_id?: number;
};

export type UnidadesListMeta = PaginatedMeta & {
  permissions?: Record<string, { can_edit: boolean }>;
};

export type UnidadDetail = UnidadListItem & {
  grupo_nombre?: string;
  rama_nombre?: string;
  tipo_composicion?: string;
  cupo_maximo?: number | null;
  updated_at?: string;
  fecha_baja?: string | null;
  motivo_baja?: string | null;
  baja_por_nombre?: string | null;
};

export type UnidadSummary = {
  beneficiarios_activos: number;
  subgrupos: number;
  adultos_asignados: number;
};

export type UnidadDetailMeta = DetailMeta & {
  summary?: UnidadSummary;
  permissions?: StructuralPermissions & { can_manage_ciclos?: boolean };
};

export type UnidadPayload = {
  grupo: number;
  rama: number;
  nombre: string;
  tipo_composicion: string;
  estado: string;
  cupo_maximo: number | null;
};
export type UnidadBrandingPayload = {
  logo?: File;
  portada?: File;
  restaurar_logo?: boolean;
  restaurar_portada?: boolean;
};
export type UnidadEditPayload =
  & Partial<Omit<UnidadPayload, "grupo" | "rama" | "estado">>
  & UnidadBrandingPayload;
export type Subgrupo = {
  id: number;
  nombre: string;
  unidad: number;
  unidad_nombre: string;
  lider_juvenil: number | null;
};
export type SubgrupoPayload = {
  nombre: string;
  unidad: number;
  lider_juvenil?: number | null;
};
export type SubgrupoMiembro = {
  id: number;
  subgrupo: number;
  subgrupo_nombre: string;
  beneficiario: number;
  beneficiario_persona_nombre: string;
};
export type AdultoUnidadRol = {
  id: number;
  unidad: number;
  unidad_nombre: string;
  adulto: number;
  adulto_persona_nombre: string;
  rol: string;
};
export type RolUnidad = "RESPONSABLE" | "ASISTENTE" | "COLABORADOR";
export type Opcion = { id: number; nombre: string };
export type OpcionUnidad = Opcion & {
  grupo_nombre: string;
  estado: "ACTIVA" | "INACTIVA";
};
export type OpcionAltaBeneficiarioUnidad = Opcion & {
  grupo: number;
  grupo_nombre: string;
  rama: number;
  rama_nombre: string;
};
/** Units authorized for the composed adult alta, with the roles the actor may assign there. */
export type OpcionAltaAdultoUnidad = Opcion & {
  grupo: number;
  grupo_nombre: string;
  rama: number;
  rama_nombre: string;
  roles_permitidos: RolUnidad[];
};
export type OpcionDestinoMembresia = Opcion & {
  unidad: number;
  unidad_nombre: string;
};
export type StructuralPermissions = {
  can_edit?: boolean;
  can_manage_memberships?: boolean;
  can_assign_leader?: boolean;
  can_reassign?: boolean;
  can_edit_role?: boolean;
  can_manage_ciclos?: boolean;
};
export type StructuralDetailMeta = { permissions?: StructuralPermissions };
export type CicloTrabajo = {
  id: number;
  unidad: number;
  unidad_nombre: string;
  activo: boolean;
  fecha_inicio: string;
  fecha_termino: string;
  enfasis: string;
  observaciones_inicio: string;
  observaciones_salida: string;
  cerrado_at: string | null;
};
export type CicloTrabajoPayload = {
  unidad: number;
  fecha_inicio: string;
  fecha_termino: string;
  enfasis: string;
  observaciones_inicio: string;
};
export type OptionParams = {
  page?: number;
  search?: string;
  unidad_id?: number;
  rama_id?: number;
  miembro_id?: number;
  subgrupo_id?: number;
  adulto_id?: number;
};
type List<T> = ApiSuccess<T[], PaginatedMeta>;

export async function getUnidades(
  params?: UnidadesQueryParams,
): Promise<ApiSuccess<UnidadListItem[], UnidadesListMeta>> {
  const { data } = await httpClient.get<
    ApiSuccess<UnidadListItem[], UnidadesListMeta>
  >("/unidades/", { params });
  return data;
}

export async function getUnidad(
  id: number,
): Promise<ApiSuccess<UnidadDetail, UnidadDetailMeta>> {
  const { data } = await httpClient.get<ApiSuccess<UnidadDetail, UnidadDetailMeta>>(
    `/unidades/${id}/`,
  );
  return data;
}

export async function getCiclos(params: { unidad_id: number; activo?: boolean }) {
  const { data } = await httpClient.get<ApiSuccess<CicloTrabajo[], PaginatedMeta>>(
    "/unidades/ciclos/", { params },
  );
  return data;
}
export async function getCiclo(id: number) {
  const { data } = await httpClient.get<ApiSuccess<CicloTrabajo>>(`/unidades/ciclos/${id}/`);
  return data;
}
export async function createCiclo(payload: CicloTrabajoPayload) {
  const { data } = await httpClient.post<ApiSuccess<CicloTrabajo>>("/unidades/ciclos/", payload);
  return data;
}
export async function patchCiclo(id: number, payload: Partial<Omit<CicloTrabajoPayload, "unidad">>) {
  const { data } = await httpClient.patch<ApiSuccess<CicloTrabajo>>(`/unidades/ciclos/${id}/`, payload);
  return data;
}
export async function closeCiclo(id: number, observaciones_salida: string) {
  const { data } = await httpClient.post<ApiSuccess<CicloTrabajo>>(
    `/unidades/ciclos/${id}/cierre/`, { observaciones_salida },
  );
  return data;
}

export async function createUnidad(payload: UnidadPayload) {
  const { data } = await httpClient.post<ApiSuccess<UnidadDetail>>(
    "/unidades/",
    payload,
  );
  return data;
}
export async function patchUnidad(
  id: number,
  payload: UnidadEditPayload,
) {
  const multipart = hasBrandingChange(payload);
  const body = multipart ? unidadEditFormData(payload) : unidadEditJson(payload);
  const { data } = await httpClient.patch<ApiSuccess<UnidadDetail>>(
    `/unidades/${id}/`,
    body,
  );
  return data;
}
export async function deactivateUnidad(id: number, motivo_baja: string) {
  const { data } = await httpClient.post<ApiSuccess<UnidadDetail>>(
    `/unidades/${id}/baja/`,
    { motivo_baja },
  );
  return data;
}
export async function reactivateUnidad(id: number, motivo: string) {
  const { data } = await httpClient.post<ApiSuccess<UnidadDetail>>(
    `/unidades/${id}/reactivacion/`,
    { motivo },
  );
  return data;
}
export async function patchUnidadBranding(
  id: number,
  payload: UnidadBrandingPayload,
) {
  const form = new FormData();
  if (payload.logo) form.append("logo", payload.logo);
  if (payload.portada) form.append("portada", payload.portada);
  if (payload.restaurar_logo) form.append("restaurar_logo", "true");
  if (payload.restaurar_portada) form.append("restaurar_portada", "true");
  const { data } = await httpClient.patch<ApiSuccess<UnidadDetail>>(
    `/unidades/${id}/branding/`, form,
  );
  return data;
}

function hasBrandingChange(payload: UnidadEditPayload) {
  return Boolean(
    payload.logo ||
      payload.portada ||
      payload.restaurar_logo ||
      payload.restaurar_portada,
  );
}

function unidadEditJson(payload: UnidadEditPayload) {
  const { nombre, tipo_composicion, cupo_maximo } = payload;
  return {
    ...(nombre !== undefined ? { nombre } : {}),
    ...(tipo_composicion !== undefined ? { tipo_composicion } : {}),
    ...(cupo_maximo !== undefined ? { cupo_maximo } : {}),
  };
}

function unidadEditFormData(payload: UnidadEditPayload) {
  const form = new FormData();
  const json = unidadEditJson(payload);
  if (json.nombre !== undefined) form.append("nombre", json.nombre);
  if (json.tipo_composicion !== undefined)
    form.append("tipo_composicion", json.tipo_composicion);
  if (json.cupo_maximo !== undefined)
    form.append("cupo_maximo", json.cupo_maximo === null ? "" : String(json.cupo_maximo));
  if (payload.logo) form.append("logo", payload.logo);
  if (payload.portada) form.append("portada", payload.portada);
  if (payload.restaurar_logo) form.append("restaurar_logo", "true");
  if (payload.restaurar_portada) form.append("restaurar_portada", "true");
  return form;
}
export async function getSubgrupos(
  params: { unidad_id?: number; page?: number } = {},
): Promise<List<Subgrupo>> {
  const { data } = await httpClient.get<List<Subgrupo>>(
    "/unidades/subgrupos/",
    { params },
  );
  return data;
}
export async function getSubgrupo(
  id: number,
): Promise<ApiSuccess<Subgrupo, StructuralDetailMeta>> {
  const { data } = await httpClient.get<
    ApiSuccess<Subgrupo, StructuralDetailMeta>
  >(`/unidades/subgrupos/${id}/`);
  return data;
}
export async function createSubgrupo(payload: SubgrupoPayload) {
  const { data } = await httpClient.post<ApiSuccess<Subgrupo>>(
    "/unidades/subgrupos/",
    payload,
  );
  return data;
}
export async function patchSubgrupo(
  id: number,
  payload: Pick<SubgrupoPayload, "nombre" | "lider_juvenil">,
) {
  const { data } = await httpClient.patch<ApiSuccess<Subgrupo>>(
    `/unidades/subgrupos/${id}/`,
    payload,
  );
  return data;
}
export async function getSubgrupoMiembros(
  params: {
    subgrupo_id?: number;
    beneficiario_id?: number;
    page?: number;
  } = {},
): Promise<List<SubgrupoMiembro>> {
  const { data } = await httpClient.get<List<SubgrupoMiembro>>(
    "/unidades/subgrupos-miembros/",
    { params },
  );
  return data;
}
export async function getSubgrupoMiembro(
  id: number,
): Promise<ApiSuccess<SubgrupoMiembro, StructuralDetailMeta>> {
  const { data } = await httpClient.get<
    ApiSuccess<SubgrupoMiembro, StructuralDetailMeta>
  >(`/unidades/subgrupos-miembros/${id}/`);
  return data;
}
export async function createSubgrupoMiembro(payload: {
  subgrupo: number;
  beneficiario: number;
}) {
  const { data } = await httpClient.post<ApiSuccess<SubgrupoMiembro>>(
    "/unidades/subgrupos-miembros/",
    payload,
  );
  return data;
}
export async function reassignSubgrupoMiembro(id: number, subgrupo: number) {
  const { data } = await httpClient.patch<ApiSuccess<SubgrupoMiembro>>(
    `/unidades/subgrupos-miembros/${id}/reasignacion/`,
    { subgrupo },
  );
  return data;
}
export async function getAdultoUnidadRoles(
  params: { unidad_id?: number; adulto_id?: number; page?: number } = {},
): Promise<List<AdultoUnidadRol>> {
  const { data } = await httpClient.get<List<AdultoUnidadRol>>(
    "/unidades/adultos-roles/",
    { params },
  );
  return data;
}
export async function getAdultoUnidadRol(
  id: number,
): Promise<ApiSuccess<AdultoUnidadRol, StructuralDetailMeta>> {
  const { data } = await httpClient.get<
    ApiSuccess<AdultoUnidadRol, StructuralDetailMeta>
  >(`/unidades/adultos-roles/${id}/`);
  return data;
}
export async function createAdultoUnidadRol(payload: {
  unidad: number;
  adulto: number;
  rol: string;
}) {
  const { data } = await httpClient.post<ApiSuccess<AdultoUnidadRol>>(
    "/unidades/adultos-roles/",
    payload,
  );
  return data;
}
export async function patchAdultoUnidadRol(id: number, rol: string) {
  const { data } = await httpClient.patch<ApiSuccess<AdultoUnidadRol>>(
    `/unidades/adultos-roles/${id}/`,
    { rol },
  );
  return data;
}
export async function relevarResponsableUnidad(
  unidadId: number,
  payload: {
    nuevo_responsable_adulto_id: number;
    responsable_actual_adulto_id?: number;
    confirmar: boolean;
  },
) {
  const { data } = await httpClient.post<ApiSuccess<{
    unidad: number;
    responsable: AdultoUnidadRol;
    saliente: AdultoUnidadRol;
  }>>(`/unidades/${unidadId}/responsable/relevo/`, payload);
  return data;
}
async function options<T extends Opcion>(
  path: string,
  params: OptionParams,
): Promise<List<T>> {
  const { data } = await httpClient.get<List<T>>(path, { params });
  return data;
}
export const getGrupoOptions = (params: OptionParams = {}) =>
  options("/unidades/opciones/grupos/", params);
export const getUnidadOptions = (params: Pick<OptionParams, "rama_id">) =>
  options<OpcionUnidad>("/unidades/opciones/unidades/", params);
/** Units the current actor may use for the composed beneficiary alta. */
export const getBeneficiarioAltaUnidadOptions = () =>
  options<OpcionAltaBeneficiarioUnidad>("/unidades/opciones/altas-beneficiario/", {});
/** Units the current actor may use for the composed adult alta. */
export const getAdultoAltaUnidadOptions = () =>
  options<OpcionAltaAdultoUnidad>("/unidades/opciones/altas-adulto/", {});
/** Active units where the actor may add an assignment for this already-known adult. */
export const getOpcionesAsignacionAdulto = (adultoId: number) =>
  options<OpcionAltaAdultoUnidad>(
    "/unidades/opciones/asignaciones-adulto/",
    { adulto_id: adultoId },
  );
export const getBeneficiarioOptions = (params: OptionParams) =>
  options("/unidades/opciones/beneficiarios/", params);
export const getAdultoOptions = (params: OptionParams) =>
  options("/unidades/opciones/adultos/", params);
export const getMembresiaDestinoOptions = (params: OptionParams) =>
  options<OpcionDestinoMembresia>(
    "/unidades/opciones/destinos-membresia/",
    params,
  );
