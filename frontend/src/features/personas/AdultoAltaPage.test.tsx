import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import { AdultoAltaPage } from "./AdultoAltaPage";
import { useAdultoAltaUnidadesQuery } from "./usePersonasQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({
    data: { adulto: { id: 9, persona: 77 }, asignacion: { id: 3, unidad: 12, rol: "ASISTENTE" } },
  }),
  isPending: false,
}));

vi.mock("../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("./usePersonasQueries", () => ({ useAdultoAltaUnidadesQuery: vi.fn() }));
vi.mock("./usePersonasMutations", () => ({ useAdultoAltaMutation: vi.fn(() => mutation) }));

const units = {
  isLoading: false,
  isError: false,
  data: {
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
      {
        id: 20,
        nombre: "Manada Sur",
        grupo: 3,
        grupo_nombre: "Grupo Norte",
        rama: 5,
        rama_nombre: "Manada",
        roles_permitidos: ["RESPONSABLE", "ASISTENTE", "COLABORADOR"],
      },
    ],
  },
};

function renderPage(rolPrincipal: "DIRIGENTE" | "GUIADORA", path = "/app/personas/adultos/nuevo-dirigente") {
  const router = createMemoryRouter([
    {
      path: "/app/personas/adultos/nuevo-dirigente",
      element: <AdultoAltaPage rolPrincipal="DIRIGENTE" />,
    },
    {
      path: "/app/personas/adultos/nuevo-guiadora",
      element: <AdultoAltaPage rolPrincipal="GUIADORA" />,
    },
    { path: "/app/personas/adultos/:adultoId", element: <p>Ficha del adulto</p> },
  ], { initialEntries: [rolPrincipal === "DIRIGENTE" ? path : "/app/personas/adultos/nuevo-guiadora"] });
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
}

async function fillIdentity() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("RUT"), "12.345.678-5");
  await user.type(screen.getByLabelText("Nombres"), "Nueva");
  await user.type(screen.getByLabelText("Apellidos"), "Dirigente");
  await user.type(screen.getByLabelText("Fecha de nacimiento"), "1995-05-05");
  await user.type(screen.getByLabelText("Dirección"), "Calle Scout 1");
  await user.type(screen.getByLabelText("Teléfono"), "+56911111111");
  await user.type(screen.getByLabelText("Vigente hasta"), "2030-01-01");
  await user.upload(
    screen.getByLabelText("Certificado PDF"),
    new File(["%PDF-1.4"], "certificado.pdf", { type: "application/pdf" }),
  );
  return user;
}

describe("AdultoAltaPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutation.mutateAsync.mockResolvedValue({
      data: { adulto: { id: 9, persona: 77 }, asignacion: { id: 3, unidad: 12, rol: "ASISTENTE" } },
    });
    mutation.isPending = false;
    vi.mocked(useAdultoAltaUnidadesQuery).mockReturnValue(units as never);
  });

  it("renders the dedicated dirigente and guiadora pages with the fixed profile", () => {
    renderPage("DIRIGENTE");
    expect(screen.getByRole("heading", { name: "Nuevo dirigente" })).toBeInTheDocument();
    expect(screen.getByText("dirigente", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/nunca se deduce del sexo/)).toBeInTheDocument();
    expect(screen.getByText("Volver")).toBeInTheDocument();
  });

  it("only offers the cargos authorized for the selected unit", async () => {
    renderPage("DIRIGENTE");
    const unitSelect = screen.getByLabelText("Unidad autorizada") as HTMLSelectElement;
    expect(unitSelect).toBeInTheDocument();
    await userEvent.selectOptions(unitSelect, "12");
    const roleSelect = screen.getByLabelText("Cargo en la unidad") as HTMLSelectElement;
    await waitFor(() => {
      expect([...roleSelect.options].map((option) => option.value)).toEqual([
        "ASISTENTE",
        "COLABORADOR",
      ]);
    });
    expect(roleSelect.value).toBe("ASISTENTE");
  });

  it("resets a role that the newly selected unit does not authorize", async () => {
    const user = userEvent.setup();
    renderPage("DIRIGENTE");
    const unitSelect = screen.getByLabelText("Unidad autorizada") as HTMLSelectElement;
    await user.selectOptions(unitSelect, "20");
    const roleSelect = screen.getByLabelText("Cargo en la unidad") as HTMLSelectElement;
    await user.selectOptions(roleSelect, "RESPONSABLE");
    await user.selectOptions(unitSelect, "12");
    await waitFor(() => expect(roleSelect.value).toBe("ASISTENTE"));
  });

  it("submits the flat contract with the fixed profile and no privileged keys", async () => {
    renderPage("DIRIGENTE");
    const user = await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear dirigente" }));
    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        unidad: 12,
        rol_unidad: "ASISTENTE",
        rol_principal: "DIRIGENTE",
        rut: "12.345.678-5",
        fecha_nacimiento: "1995-05-05",
        sexo: "M",
      }),
    );
    const payload = vi.mocked(mutation.mutateAsync).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.certificado_inhabilidades).toBeInstanceOf(File);
    expect(payload).not.toHaveProperty("persona");
    expect(payload).not.toHaveProperty("adulto");
    expect(payload).not.toHaveProperty("usuario");
    expect(payload).not.toHaveProperty("estado");
    expect(payload).not.toHaveProperty("grupo");
    expect(payload).not.toHaveProperty("foto");
    await screen.findByText("Ficha del adulto");
  });

  it("uses the guiadora route with its own fixed profile", async () => {
    const user = userEvent.setup();
    renderPage("GUIADORA");
    expect(screen.getByRole("heading", { name: "Nueva guiadora" })).toBeInTheDocument();
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "20");
    await user.click(screen.getByRole("button", { name: "Crear guiadora" }));
    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ rol_principal: "GUIADORA", unidad: 20 }),
    );
  });

  it("shows the generic conflict message as a global error", async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockRejectedValueOnce({
      error: {
        status: 409,
        code: "conflict",
        message: "No se pudo completar el alta",
        details: {},
      },
    });
    renderPage("DIRIGENTE");
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear dirigente" }));
    expect(await screen.findByText("No se pudo completar el alta")).toBeInTheDocument();
  });

  it("maps a server unit error to the declared field", async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockRejectedValueOnce({
      error: {
        status: 400,
        code: "error",
        message: "Request error",
        details: { rol_unidad: ["La unidad ya tiene una persona responsable."] },
      },
    });
    renderPage("DIRIGENTE");
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "20");
    await user.click(screen.getByRole("button", { name: "Crear dirigente" }));
    expect(
      (await screen.findAllByText("La unidad ya tiene una persona responsable.")).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("requires a unit before submitting", async () => {
    const user = userEvent.setup();
    renderPage("DIRIGENTE");
    await fillIdentity();
    await user.click(screen.getByRole("button", { name: "Crear dirigente" }));
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    const messages = await screen.findAllByText("Selecciona una unidad.");
    expect(messages.length).toBeGreaterThanOrEqual(1);
  });

  it("explains when the actor has no authorized units", () => {
    vi.mocked(useAdultoAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: [] },
    } as never);
    renderPage("GUIADORA");
    expect(
      screen.getByText("No tienes unidades autorizadas para registrar dirigentes o guiadoras."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear guiadora" })).not.toBeInTheDocument();
  });

  it("reports when the authorized units cannot be loaded", () => {
    vi.mocked(useAdultoAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: true,
      data: undefined,
    } as never);
    renderPage("DIRIGENTE");
    expect(
      screen.getByText("No fue posible cargar tus unidades autorizadas. Intenta nuevamente."),
    ).toBeInTheDocument();
  });
});
