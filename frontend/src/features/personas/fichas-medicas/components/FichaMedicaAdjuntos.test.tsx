import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { downloadPrivateFichaMedicaAdjunto, revokePrivateFile } from "../../../../api/privateFileApi";
import { listFichaMedicaAdjuntos, uploadFichaMedicaAdjunto, type FichaMedicaAdjunto } from "../../../../api/saludApi";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { FichaMedicaAdjuntos } from "./FichaMedicaAdjuntos";

vi.mock("../../../../api/saludApi", () => ({ listFichaMedicaAdjuntos: vi.fn(), uploadFichaMedicaAdjunto: vi.fn() }));
vi.mock("../../../../api/privateFileApi", () => ({ downloadPrivateFichaMedicaAdjunto: vi.fn(), revokePrivateFile: vi.fn() }));

const documentItem: FichaMedicaAdjunto = { id: 12, tipo: "RECETA", nombre_original: "receta.pdf", tamano: 900, mime_type: "application/pdf", created_at: "2026-12-14T10:30:00Z" };

describe("FichaMedicaAdjuntos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listFichaMedicaAdjuntos).mockResolvedValue({ success: true, message: "OK", data: [documentItem] });
    vi.mocked(uploadFichaMedicaAdjunto).mockResolvedValue({ success: true, message: "OK", data: documentItem });
  });

  it("lists only metadata, uploads with the dropzone and refreshes without storing blobs", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(<FichaMedicaAdjuntos fichaId={10} />);
    expect(await screen.findByText("receta.pdf · 1 KB")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /receta.pdf/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cargar documento" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Selecciona un documento");
    const file = new File(["%PDF-1.7"], "nueva.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Archivo médico"), file);
    await user.click(screen.getByRole("button", { name: "Cargar documento" }));
    await waitFor(() => expect(uploadFichaMedicaAdjunto).toHaveBeenCalledWith(10, "RECETA", file));
    await waitFor(() => expect(listFichaMedicaAdjuntos).toHaveBeenCalledTimes(2));
  });

  it("downloads through authenticated transport and revokes ephemeral object URLs on unmount", async () => {
    const user = userEvent.setup();
    vi.mocked(downloadPrivateFichaMedicaAdjunto).mockResolvedValue({ url: "blob:medical-private", filename: "receta.pdf" });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { unmount } = renderWithQueryClient(<FichaMedicaAdjuntos fichaId={10} />);
    const button = await screen.findByRole("button", { name: "Descargar receta.pdf" });
    await user.click(button);
    await waitFor(() => expect(downloadPrivateFichaMedicaAdjunto).toHaveBeenCalledWith(10, 12, expect.any(AbortSignal)));
    expect(click).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("region", { name: "Documentos privados" })).queryByRole("link")).not.toBeInTheDocument();
    unmount();
    expect(revokePrivateFile).toHaveBeenCalledWith("blob:medical-private");
    click.mockRestore();
  });

  it("shows loss of scope without exposing a private path or retaining a blob", async () => {
    const user = userEvent.setup();
    vi.mocked(downloadPrivateFichaMedicaAdjunto).mockRejectedValue({ success: false, error: { code: "not_found", message: "Not found", status: 404, details: null } });
    renderWithQueryClient(<FichaMedicaAdjuntos fichaId={10} />);
    await user.click(await screen.findByRole("button", { name: "Descargar receta.pdf" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("tu acceso haya cambiado");
    expect(revokePrivateFile).toHaveBeenCalledWith(null);
  });

  it("aborts an unfinished download on unmount and discards a late blob", async () => {
    const user = userEvent.setup();
    let resolve!: (result: { url: string; filename: string }) => void;
    vi.mocked(downloadPrivateFichaMedicaAdjunto).mockImplementation(() => new Promise((done) => { resolve = done; }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { unmount } = renderWithQueryClient(<FichaMedicaAdjuntos fichaId={10} />);
    await user.click(await screen.findByRole("button", { name: "Descargar receta.pdf" }));
    const signal = vi.mocked(downloadPrivateFichaMedicaAdjunto).mock.calls[0][2];
    unmount();
    expect(signal?.aborted).toBe(true);
    resolve({ url: "blob:late", filename: "receta.pdf" });
    await waitFor(() => expect(revokePrivateFile).toHaveBeenCalledWith("blob:late"));
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("paginates metadata without showing another page while a new one loads", async () => {
    const user = userEvent.setup();
    vi.mocked(listFichaMedicaAdjuntos)
      .mockResolvedValueOnce({ success: true, message: "OK", data: [documentItem], meta: { count: 21, next: "?page=2", previous: null } })
      .mockImplementationOnce(() => new Promise(() => {}));
    renderWithQueryClient(<FichaMedicaAdjuntos fichaId={10} />);
    expect(await screen.findByText("receta.pdf · 1 KB")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.queryByText("receta.pdf · 1 KB")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando documentos");
    expect(listFichaMedicaAdjuntos).toHaveBeenLastCalledWith(10, 2, expect.any(AbortSignal));
  });
});
