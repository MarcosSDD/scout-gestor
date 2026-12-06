import { httpClient } from "./httpClient";
import {
  getAdultoUnidadRoles,
  getBeneficiarioOptions,
  getMembresiaDestinoOptions,
  getOpcionesAsignacionAdulto,
  getUnidadOptions,
  getUnidades,
  getAdultoAltaUnidadOptions,
  patchAdultoUnidadRol,
  patchUnidad,
  reassignSubgrupoMiembro,
} from "./unidadesApi";

vi.mock("./httpClient", () => ({
  httpClient: { get: vi.fn(), patch: vi.fn() },
}));

describe("unidadesApi", () => {
  it("sends supported unit filters to the API", async () => {
    vi.mocked(httpClient.get).mockResolvedValueOnce({
      data: { success: true, message: "OK", data: [] },
    });
    await getUnidades({ search: "Tropa", estado: "ACTIVA" });
    expect(httpClient.get).toHaveBeenCalledWith("/unidades/", {
      params: { search: "Tropa", estado: "ACTIVA" },
    });
  });

  it("uses the exact structural option and command contracts", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: {
        success: true,
        message: "OK",
        data: [
          {
            id: 11,
            nombre: "Patrulla Puma",
            unidad: 2,
            unidad_nombre: "Tropa",
          },
        ],
      },
    });
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    await getBeneficiarioOptions({ subgrupo_id: 7, page: 2 });
    const destinations = await getMembresiaDestinoOptions({ miembro_id: 9 });
    await reassignSubgrupoMiembro(9, 11);
    await patchAdultoUnidadRol(4, "ASISTENTE");
    expect(httpClient.get).toHaveBeenCalledWith(
      "/unidades/opciones/beneficiarios/",
      { params: { subgrupo_id: 7, page: 2 } },
    );
    expect(httpClient.get).toHaveBeenCalledWith(
      "/unidades/opciones/destinos-membresia/",
      { params: { miembro_id: 9 } },
    );
    expect(httpClient.patch).toHaveBeenCalledWith(
      "/unidades/subgrupos-miembros/9/reasignacion/",
      { subgrupo: 11 },
    );
    expect(httpClient.patch).toHaveBeenCalledWith(
      "/unidades/adultos-roles/4/",
      { rol: "ASISTENTE" },
    );
    expect(destinations.data[0]).toMatchObject({
      unidad: 2,
      unidad_nombre: "Tropa",
    });
  });

  it("sends an existing unit edit with branding as one allowed multipart payload", async () => {
    vi.mocked(httpClient.patch).mockClear();
    vi.mocked(httpClient.patch).mockResolvedValue({
      data: { success: true, message: "OK", data: {} },
    });
    const logo = new File(["logo"], "logo.png", { type: "image/png" });

    await patchUnidad(7, {
      nombre: "Tropa Norte",
      estado: "ACTIVA",
      tipo_composicion: "MIXTA",
      cupo_maximo: null,
      logo,
      restaurar_portada: true,
    });

    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    const [path, body] = vi.mocked(httpClient.patch).mock.calls[0]!;
    expect(path).toBe("/unidades/7/");
    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect(form.get("nombre")).toBe("Tropa Norte");
    expect(form.get("estado")).toBe("ACTIVA");
    expect(form.get("tipo_composicion")).toBe("MIXTA");
    expect(form.get("cupo_maximo")).toBe("");
    expect(form.get("logo")).toBe(logo);
    expect(form.get("restaurar_portada")).toBe("true");
    expect([...form.keys()]).toEqual([
      "nombre",
      "estado",
      "tipo_composicion",
      "cupo_maximo",
      "logo",
      "restaurar_portada",
    ]);
  });

  it("requests unit options scoped by branch", async () => {
    vi.mocked(httpClient.get).mockResolvedValueOnce({
      data: { success: true, message: "OK", data: [] },
    });
    await getUnidadOptions({ rama_id: 4 });
    expect(httpClient.get).toHaveBeenCalledWith(
      "/unidades/opciones/unidades/",
      { params: { rama_id: 4 } },
    );
  });

  it("requests adult alta unit options from the dedicated endpoint", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: {
        success: true,
        message: "OK",
        data: [
          {
            id: 12,
            nombre: "Tropa Puma",
            grupo: 3,
            grupo_nombre: "Grupo Norte",
            rama: 2,
            rama_nombre: "Tropa",
            roles_permitidos: ["ASISTENTE", "COLABORADOR"],
          },
        ],
      },
    });
    const result = await getAdultoAltaUnidadOptions();
    expect(httpClient.get).toHaveBeenCalledWith(
      "/unidades/opciones/altas-adulto/",
      { params: {} },
    );
    expect(result.data[0]?.roles_permitidos).toEqual(["ASISTENTE", "COLABORADOR"]);
  });

  it("filters adult assignments and requests adult-scoped destinations", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({
      data: { success: true, message: "OK", data: [] },
    });
    await getAdultoUnidadRoles({ adulto_id: 7 });
    await getOpcionesAsignacionAdulto(7);
    expect(httpClient.get).toHaveBeenCalledWith("/unidades/adultos-roles/", {
      params: { adulto_id: 7 },
    });
    expect(httpClient.get).toHaveBeenCalledWith(
      "/unidades/opciones/asignaciones-adulto/",
      { params: { adulto_id: 7 } },
    );
  });
});
