import { httpClient } from "./httpClient";
import {
  getAdultos,
  getApoderados,
  getBeneficiarios,
  getPersonas,
  patchBeneficiario,
  patchPersona,
  patchProgresion,
  getApoderadosAlta,
  createBeneficiarioConApoderadoExistente,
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

  it("envía PATCH de beneficiario y progresión con los contratos acotados", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    await patchBeneficiario(4, { fecha_ingreso: "2020-01-01" });
    await patchProgresion(7, {
      beneficiario: 4,
      fecha: "2025-01-01",
      tipo: "DURANTE_CICLO",
      texto: "Avance observado",
      areas: [1, 2],
    });
    expect(httpClient.patch).toHaveBeenNthCalledWith(
      1,
      "/personas/beneficiarios/4/",
      { fecha_ingreso: "2020-01-01" },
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

  it("usa FormData para una foto seleccionada", async () => {
    vi.mocked(httpClient.patch).mockResolvedValue({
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
