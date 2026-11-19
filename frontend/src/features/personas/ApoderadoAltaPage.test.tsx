import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import { ApoderadoAltaPage } from "./ApoderadoAltaPage";
import { useApoderadoAltaBeneficiariosQuery } from "./usePersonasQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { apoderado: { id: 33, persona: 81 }, apoderado_beneficiarios: [] } }),
  isPending: false,
}));

vi.mock("../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("./usePersonasQueries", () => ({ useApoderadoAltaBeneficiariosQuery: vi.fn() }));
vi.mock("./usePersonasMutations", () => ({ useApoderadoAltaMutation: vi.fn(() => mutation) }));

function renderPage(path = "/app/personas/apoderados/nuevo") {
  const router = createMemoryRouter([
    { path: "/app/personas/apoderados", element: <h1>Apoderados</h1> },
    { path: "/app/personas/apoderados/nuevo", element: <ApoderadoAltaPage /> },
    { path: "/app/personas/beneficiarios/:beneficiarioId/apoderados/nuevo", element: <ApoderadoAltaPage /> },
    { path: "/app/personas/apoderados/:id", element: <p>Ficha</p> },
    { path: "/app/personas/beneficiarios/:id", element: <p>Ficha del beneficiario</p> },
  ], { initialEntries: [path] });
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("ApoderadoAltaPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
    mutation.mutateAsync.mockResolvedValue({ data: { apoderado: { id: 33, persona: 81 }, apoderado_beneficiarios: [] } });
    vi.mocked(useApoderadoAltaBeneficiariosQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: [{ id: 7, nombre_completo: "Nina Scout" }], meta: { previous: null, next: null } },
    } as never);
  });

  it("vuelve sin confirmación cuando no hay cambios", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("link", { name: "Volver" }));
    expect(await screen.findByRole("heading", { name: "Apoderados" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("muestra la confirmación al abandonar un alta y permite continuar o descartar", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("Nombres"), "Ana");
    await user.click(screen.getByRole("link", { name: "Volver" }));
    expect(await screen.findByRole("dialog", { name: "Cambios sin guardar" })).toHaveAttribute("open");
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByLabelText("Nombres")).toHaveValue("Ana");
    await user.type(screen.getByLabelText("Apellidos"), "Scout");
    await user.click(screen.getByRole("link", { name: "Volver" }));
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));
    expect(await screen.findByRole("heading", { name: "Apoderados" })).toBeInTheDocument();
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("requires a beneficiary before submitting the standalone form", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Crear apoderado" }));
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    expect((await screen.findAllByText("Selecciona al menos un beneficiario.")).length).toBeGreaterThan(0);
  });

  it("keeps the beneficiary context selected and locked", () => {
    renderPage("/app/personas/beneficiarios/44/apoderados/nuevo");
    expect(screen.getByText("Este beneficiario está vinculado desde su ficha.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar beneficiario" })).not.toBeInTheDocument();
  });

  it("sends only the guardian and relationship contract", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("RUT"), "11.111.111-1");
    await user.type(screen.getByLabelText("Nombres"), "Ana");
    await user.type(screen.getByLabelText("Apellidos"), "Rojas");
    await user.type(screen.getByLabelText("Fecha de nacimiento"), "1980-01-01");
    await user.type(screen.getByLabelText("Dirección"), "Calle Scout 1");
    await user.type(screen.getByLabelText("Teléfono"), "+56911111111");
    await user.click(screen.getByRole("checkbox", { name: "Nina Scout" }));
    await user.click(screen.getByRole("button", { name: "Crear apoderado" }));
    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      apoderado: { rut: "11.111.111-1", nombres: "Ana", apellidos: "Rojas", fecha_nacimiento: "1980-01-01", sexo: "M", direccion: "Calle Scout 1", telefono: "+56911111111" },
      relaciones: [{ beneficiario: 7, parentesco: "MADRE", autoriza_salidas_terreno: false }],
    });
    expect(await screen.findByText("Ficha")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
