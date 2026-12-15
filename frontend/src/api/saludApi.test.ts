import { vi } from "vitest";
import { httpClient } from "./httpClient";
import { listFichaMedicaAdjuntos, uploadFichaMedicaAdjunto } from "./saludApi";

vi.mock("./httpClient", () => ({ httpClient: { get: vi.fn(), post: vi.fn() } }));

describe("saludApi adjuntos", () => {
  it("uploads only tipo and archivo as multipart, never a client-controlled parent or path", async () => {
    vi.mocked(httpClient.post).mockResolvedValue({ data: { success: true, data: { id: 2 } } });
    const file = new File(["pdf"], "receta.pdf", { type: "application/pdf" });
    await uploadFichaMedicaAdjunto(8, "RECETA", file);
    expect(httpClient.post).toHaveBeenCalledWith("/salud/fichas-medicas/8/adjuntos/", expect.any(FormData));
    const body = vi.mocked(httpClient.post).mock.calls[0][1] as FormData;
    expect([...body.keys()]).toEqual(["tipo", "archivo"]);
    expect(body.get("archivo")).toBe(file);
  });

  it("loads document metadata through a cancelable private request", async () => {
    vi.mocked(httpClient.get).mockResolvedValue({ data: { success: true, data: [] } });
    const signal = new AbortController().signal;
    await listFichaMedicaAdjuntos(8, 2, signal);
    expect(httpClient.get).toHaveBeenCalledWith("/salud/fichas-medicas/8/adjuntos/", { params: { page: 2 }, signal });
  });
});
