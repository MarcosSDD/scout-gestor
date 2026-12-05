import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { ApoderadoAltaPage } from "./ApoderadoAltaPage";
import { useApoderadoAltaBeneficiariosPageLoader, useApoderadosBeneficiarioQuery } from "../hooks/useApoderadosQueries";
import {
  useBeneficiarioAltaApoderadosPageLoader,
  useBeneficiarioDetailQuery,
} from "../../beneficiarios/hooks/useBeneficiariosQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { apoderado: { id: 33, persona: 81 }, apoderado_beneficiarios: [] } }),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useApoderadosQueries", () => ({ useApoderadoAltaBeneficiariosPageLoader: vi.fn(), useApoderadosBeneficiarioQuery: vi.fn() }));
vi.mock("../../beneficiarios/hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioAltaApoderadosPageLoader: vi.fn(),
  useBeneficiarioDetailQuery: vi.fn(),
}));
vi.mock("../hooks/useApoderadosMutations", () => ({ useApoderadoAltaMutation: vi.fn(() => mutation), useApoderadoBeneficiarioMutation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })), useBajaApoderadoBeneficiarioMutation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })) }));
vi.mock("../../../../shared/forms/AsyncOptionSelect", () => ({
  AsyncOptionSelect: ({ label, onChange, error }: {
    label: string;
    onChange: (id: number, option: { value: number; label: string }) => void;
    error?: string;
  }) => (
    <div>
      <button type="button" aria-label={label} onClick={() => onChange(7, { value: 7, label: "Nina Scout" })}>
        Buscar y agregar beneficiario
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  ),
}));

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
    vi.mocked(useApoderadoAltaBeneficiariosPageLoader).mockReturnValue(
      vi.fn().mockResolvedValue({
        options: [{ value: 7, label: "Nina Scout" }],
        hasMore: false,
      }),
    );
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({ data: { data: { persona: { nombres: "Nina", apellidos: "Scout" }, unidad: 17 }, meta: { permissions: { can_add_apoderado: true } } }, isLoading: false, isError: false } as never);
    vi.mocked(useApoderadosBeneficiarioQuery).mockReturnValue({ data: { data: [] }, isLoading: false, isError: false } as never);
    vi.mocked(useBeneficiarioAltaApoderadosPageLoader).mockReturnValue(vi.fn().mockResolvedValue({ options: [], hasMore: false }));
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

  it("shows the beneficiary context and associated guardian manager", () => {
    renderPage("/app/personas/beneficiarios/44/apoderados/nuevo");
    expect(screen.getByText("Nina Scout")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Apoderados asociados/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vincular apoderado existente" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Crear nuevo apoderado" })).toHaveAttribute("aria-expanded", "false");
    expect(useBeneficiarioAltaApoderadosPageLoader).toHaveBeenCalledWith(17);
  });

  it("uses an exclusive accordion for association actions and preserves draft values", async () => {
    const user = userEvent.setup();
    renderPage("/app/personas/beneficiarios/44/apoderados/nuevo");
    const linkToggle = screen.getByRole("button", { name: "Vincular apoderado existente" });
    const createToggle = screen.getByRole("button", { name: "Crear nuevo apoderado" });

    await user.click(createToggle);
    expect(createToggle).toHaveAttribute("aria-expanded", "true");
    await user.type(screen.getByLabelText("Nombres"), "Ana");

    await user.click(linkToggle);
    expect(createToggle).toHaveAttribute("aria-expanded", "false");
    expect(linkToggle).toHaveAttribute("aria-expanded", "true");

    await user.click(createToggle);
    expect(linkToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Nombres")).toHaveValue("Ana");

    await user.click(createToggle);
    expect(createToggle).toHaveAttribute("aria-expanded", "false");
  });

  it("does not submit an already associated guardian", async () => {
    const user = userEvent.setup();
    const linkMutation = vi.fn();
    vi.mocked(useApoderadosBeneficiarioQuery).mockReturnValue({
      data: {
        data: [
          {
            id: 1,
            apoderado: 7,
            apoderado_persona_nombre: "Apoderado existente",
            beneficiario: 44,
            beneficiario_persona_nombre: "Nina Scout",
            parentesco: "MADRE",
            autoriza_salidas_terreno: false,
            fecha_autorizacion: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
    } as never);
    const mutations = await import("../hooks/useApoderadosMutations");
    vi.mocked(mutations.useApoderadoBeneficiarioMutation).mockReturnValue({
      mutateAsync: linkMutation,
      isPending: false,
    } as never);
    renderPage("/app/personas/beneficiarios/44/apoderados/nuevo");

    await user.click(screen.getByRole("button", { name: "Vincular apoderado existente" }));
    await user.click(screen.getByRole("button", { name: "Buscar apoderado" }));
    await user.click(screen.getByRole("button", { name: "Vincular apoderado" }));

    expect(await screen.findByText("Este apoderado ya está asociado al beneficiario.")).toBeInTheDocument();
    expect(linkMutation).not.toHaveBeenCalled();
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
    await user.click(screen.getByRole("button", { name: "Buscar y agregar beneficiario" }));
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
