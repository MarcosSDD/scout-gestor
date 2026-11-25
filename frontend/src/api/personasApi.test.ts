import { httpClient } from "./httpClient";
import {
  getAdulto,
  getAdultos,
  getApoderados,
  getBeneficiarios,
  getPersonas,
  getBeneficiarioEdicion,
  getApoderadoEdicion,
  getApoderadoBeneficiarios,
  patchBeneficiarioEdicion,
  patchApoderadoEdicion,
  patchPersona,
  patchProgresion,
  getApoderadosAlta,
  createBeneficiarioConApoderadoExistente,
  createAdultoAlta,
  patchAdulto,
  getAdultoEdicion,
  patchAdultoEdicion,
} from "./personasApi";

vi.mock("./httpClient", () => ({
  httpClient: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));

describe("personasApi", () => {
  beforeEach(() => {
    vi.mocked(httpClient.get).mockReset();
    vi.mocked(httpClient.patch).mockReset();
    vi.mocked(httpClient.post).mockReset();
  });

  it("consulta opciones scoped y crea con el ID del apoderado, sin identidad anidada", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({ data: { success: true, data: [] } });
    vi.mocked(httpClient.post).mockResolvedValue({ data: { success: true, data: {} } });
    await getApoderadosAlta({ unidad_id: 8, search: "Ana", page: 2 });
    await createBeneficiarioConApoderadoExistente({
      unidad: 8,
      apoderado: 31,
      beneficiario: {
        rut: "1-9", nombres: "N", apellidos: "A", fecha_nacimiento: "2015-01-01",
        sexo: "F", fecha_ingreso: "2026-01-01", direccion: "D", telefono: "T", email: "",
      },
      parentesco: "MADRE",
      autoriza_salidas_terreno: false,
    });
    expect(httpClient.get).toHaveBeenCalledWith("/personas/opciones/apoderados-alta/", {
      params: { unidad_id: 8, search: "Ana", page: 2 },
    });
    expect(httpClient.post).toHaveBeenCalledWith(
      "/personas/altas/beneficiario/apoderado-existente/",
      expect.objectContaining({ unidad: 8, apoderado: 31 }),
    );
    expect(vi.mocked(httpClient.post).mock.calls[0]?.[1]).not.toHaveProperty("apoderado.rut");
  });

  it("sends filters to each read endpoint", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: { success: true, message: "OK", data: [] },
    });
    await getPersonas({ search: "Ana", estado: "ACTIVO" });
    await getAdultos({ rol_principal: "GUIADORA" });
    await getBeneficiarios({ unidad_id: 4 });
    await getApoderados({ es_miembro_comite: "true" });

    expect(httpClient.get).toHaveBeenNthCalledWith(1, "/personas/", {
      params: { search: "Ana", estado: "ACTIVO" },
    });
    expect(httpClient.get).toHaveBeenNthCalledWith(2, "/personas/adultos/", {
      params: { rol_principal: "GUIADORA" },
    });
    expect(httpClient.get).toHaveBeenNthCalledWith(
      3,
      "/personas/beneficiarios/",
      { params: { unidad_id: 4 } },
    );
    expect(httpClient.get).toHaveBeenNthCalledWith(4, "/personas/apoderados/", {
      params: { es_miembro_comite: "true" },
    });
  });

  it("consulta y actualiza la edición compuesta del beneficiario con el contrato acotado", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    vi.mocked(httpClient.get).mockResolvedValue({ data: { success: true, message: "OK", data: {} } });
    await getBeneficiarioEdicion(4);
    await patchBeneficiarioEdicion(4, {
      persona: { nombres: "Ana" },
      beneficiario: { fecha_ingreso: "2020-01-01" },
    });
    await patchProgresion(7, {
      beneficiario: 4,
      fecha: "2025-01-01",
      tipo: "DURANTE_CICLO",
      texto: "Avance observado",
      areas: [1, 2],
    });
    expect(httpClient.get).toHaveBeenCalledWith("/personas/beneficiarios/4/edicion/");
    expect(httpClient.patch).toHaveBeenNthCalledWith(
      1,
      "/personas/beneficiarios/4/edicion/",
      { persona: { nombres: "Ana" }, beneficiario: { fecha_ingreso: "2020-01-01" } },
    );
    expect(httpClient.patch).toHaveBeenNthCalledWith(
      2,
      "/personas/progresiones/7/",
      {
        beneficiario: 4,
        fecha: "2025-01-01",
        tipo: "DURANTE_CICLO",
        texto: "Avance observado",
        areas: [1, 2],
      },
    );
  });

  it("consulta y actualiza la edición compuesta del apoderado sin FKs de beneficiario", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({ data: { success: true, message: "OK", data: {} } });
    vi.mocked(httpClient.get).mockResolvedValue({ data: {
      success: true,
      message: "OK",
      data: {
        persona: {},
        relaciones: [{
          id: 21, parentesco: "TUTOR", autoriza_salidas_terreno: false, fecha_autorizacion: null,
          beneficiario: { id: 4, persona: { nombres: "Ben", apellidos: "Uno" }, unidad: { nombre: "Pumas", rama: { nombre: "Tropa" } } },
        }],
      },
    } });
    const detail = await getApoderadoEdicion(6);
    await patchApoderadoEdicion(6, {
      persona: { telefono: "+56912345678" },
      relaciones: [{ id: 21, parentesco: "TUTOR" }],
    });
    expect(httpClient.get).toHaveBeenCalledWith("/personas/apoderados/6/edicion/");
    expect(detail.data.relaciones[0].beneficiario).toEqual({
      id: 4, nombres: "Ben", apellidos: "Uno", unidad_nombre: "Pumas", rama_nombre: "Tropa",
    });
    expect(httpClient.patch).toHaveBeenCalledWith("/personas/apoderados/6/edicion/", {
      persona: { telefono: "+56912345678" },
      relaciones: [{ id: 21, parentesco: "TUTOR" }],
    });
    expect(vi.mocked(httpClient.patch).mock.calls[0]?.[1]).not.toHaveProperty(
      "relaciones.0.beneficiario",
    );
  });

  it("requests a paginated guardian-beneficiary listing", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({ data: { success: true, message: "OK", data: [] } });
    await getApoderadoBeneficiarios(6, 2);
    expect(httpClient.get).toHaveBeenCalledWith("/personas/apoderados-beneficiarios/", {
      params: { apoderado_id: 6, page: 2 },
    });
  });

  it("envía el alta de adulto como FormData plano sin perfil controlado por cliente", async () => {
    vi.mocked(httpClient.post).mockResolvedValue({
      data: {
        success: true,
        message: "OK",
        data: {
          adulto: { id: 9, persona: 77 },
          asignacion: { id: 3, unidad: 12, rol: "ASISTENTE" },
        },
      },
    });
    const certificado = new File(["x"], "certificado.pdf", { type: "application/pdf" });
    await createAdultoAlta({
      unidad: 12,
      rol_unidad: "ASISTENTE",
      rut: "12.345.678-5",
      nombres: "Nueva",
      apellidos: "Dirigente",
      fecha_nacimiento: "1995-05-05",
      sexo: "F",
      direccion: "D",
      telefono: "T",
      email: "",
      certificado_inhabilidades: certificado,
      certificado_vigencia_hasta: "2030-01-01",
    });
    const [path, body] = vi.mocked(httpClient.post).mock.calls[0]!;
    expect(path).toBe("/personas/altas/adulto/");
    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect(form.get("unidad")).toBe("12");
    expect(form.get("rol_unidad")).toBe("ASISTENTE");
    expect(form.get("rol_principal")).toBeNull();
    expect(form.get("certificado_inhabilidades")).toBe(certificado);
    // Privileged or unrelated keys never travel in the composed alta payload.
    expect(form.has("persona")).toBe(false);
    expect(form.has("adulto")).toBe(false);
    expect(form.has("usuario")).toBe(false);
    expect(form.has("estado")).toBe(false);
    expect(form.has("grupo")).toBe(false);
    expect(form.has("foto")).toBe(false);
  });

  it("omite el certificado pendiente del FormData de alta adulta", async () => {
    vi.mocked(httpClient.post).mockResolvedValue({ data: { success: true, message: "OK", data: {} } });
    await createAdultoAlta({
      unidad: 12, rol_unidad: "ASISTENTE", rut: "12.345.678-5", nombres: "Nueva",
      apellidos: "Dirigente", fecha_nacimiento: "1995-05-05", sexo: "F", direccion: "D", telefono: "T",
    });
    const [, body] = vi.mocked(httpClient.post).mock.calls[0]!;
    const form = body as FormData;
    expect(form.has("certificado_inhabilidades")).toBe(false);
    expect(form.has("certificado_vigencia_hasta")).toBe(false);
  });

  it("actualiza únicamente el perfil propio del adulto", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    await patchAdulto(9, { rol_principal: "GUIADORA" });
    expect(httpClient.patch).toHaveBeenCalledWith("/personas/adultos/9/", {
      rol_principal: "GUIADORA",
    });
  });

  it("consulta y actualiza al adulto mediante un único contrato compuesto", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: { success: true, message: "OK", data: { persona: {}, adulto: {} } },
    });
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    await getAdultoEdicion(9);
    await patchAdultoEdicion(9, {
      persona: { telefono: "+56912345678" },
      adulto: { rol_principal: "GUIADORA" },
      asignacion: { unidad: 12, rol: "ASISTENTE" },
    });
    expect(httpClient.get).toHaveBeenCalledWith("/personas/adultos/9/edicion/");
    expect(httpClient.patch).toHaveBeenCalledWith("/personas/adultos/9/edicion/", {
      persona: { telefono: "+56912345678" },
      adulto: { rol_principal: "GUIADORA" },
      asignacion: { unidad: 12, rol: "ASISTENTE" },
    });
  });

  it("serializa las secciones compuestas junto a la foto en una sola petición multipart", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    const foto = new File(["x"], "foto.jpg", { type: "image/jpeg" });
    await patchAdultoEdicion(9, { persona: { nombres: "Ana" }, foto });
    const [path, body] = vi.mocked(httpClient.patch).mock.calls[0]!;
    expect(path).toBe("/personas/adultos/9/edicion/");
    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect(form.get("persona")).toBe(JSON.stringify({ nombres: "Ana" }));
    expect(form.get("foto")).toBe(foto);
  });

  it("conserva los roles editables como meta hermana de los permisos", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: {
        success: true,
        message: "OK",
        data: { id: 9, persona: { id: 42 } },
        meta: {
          permissions: { can_edit: true },
          roles_editables: ["DIRIGENTE", "GUIADORA", "COLABORADOR"],
        },
      },
    });
    const result = await getAdulto(9);
    expect(httpClient.get).toHaveBeenCalledWith("/personas/adultos/9/");
    expect(result.meta?.roles_editables).toEqual([
      "DIRIGENTE",
      "GUIADORA",
      "COLABORADOR",
    ]);
    expect(result.meta?.permissions).toEqual({ can_edit: true });
  });

  it("usa FormData para una foto seleccionada", async () => {    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    await patchPersona(2, {
      foto: new File(["x"], "foto.jpg", { type: "image/jpeg" }),
    });
    expect(vi.mocked(httpClient.patch).mock.calls[0]?.[1]).toBeInstanceOf(
      FormData,
    );
  });
});
