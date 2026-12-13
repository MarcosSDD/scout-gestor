export const personasQueryKeys = {
  all: ["personas"] as const,
  list: (params: object) => ["personas", "list", params] as const,
  persona: (id: number) => ["personas", "detail", id] as const,
  adultos: ["personas", "adultos"] as const,
  adultosList: (params: object) =>
    ["personas", "adultos", "list", params] as const,
  beneficiario: (id: number) =>
    ["personas", "beneficiarios", "detail", id] as const,
  beneficiariosList: (params: object) =>
    ["personas", "beneficiarios", "list", params] as const,
  apoderadosBeneficiario: (id: number) =>
    ["personas", "beneficiarios", id, "apoderados"] as const,
  apoderadoBeneficiarios: (id: number, page: number) =>
    ["personas", "apoderados", id, "beneficiarios", page] as const,
  apoderadoBeneficiariosAll: (id: number) =>
    ["personas", "apoderados", id, "beneficiarios"] as const,
  apoderado: (id: number) =>
    ["personas", "apoderados", "detail", id] as const,
  apoderadosList: (params: object) =>
    ["personas", "apoderados", "list", params] as const,
  beneficiarioEdicion: (id: number) =>
    ["personas", "beneficiarios", "edicion", id] as const,
  apoderadoEdicion: (id: number) =>
    ["personas", "apoderados", "edicion", id] as const,
  adultoEdicion: (id: number) =>
    ["personas", "adultos", "edicion", id] as const,
  adulto: (id: number) => ["personas", "adultos", "detail", id] as const,
  ramas: ["catalogos", "ramas"] as const,
  areasDesarrollo: ["personas", "areas-desarrollo"] as const,
  progresiones: (beneficiario: number, params?: { page: number; page_size: number }) =>
    params
      ? (["personas", "progresiones", beneficiario, params] as const)
      : (["personas", "progresiones", beneficiario] as const),
  progresion: (id: number) => ["personas", "progresion", id] as const,
  altaUnidades: ["personas", "altas", "beneficiario", "unidades"] as const,
  altaAdultoUnidades: ["personas", "altas", "adulto", "unidades"] as const,
  altaApoderados: (params: { unidad_id: number; search: string; page: number }) =>
    ["personas", "altas", "beneficiario", "apoderados", params] as const,
  altaApoderadoBeneficiarios: (params: { search: string; page: number }) =>
    ["personas", "altas", "apoderado", "beneficiarios", params] as const,
};
