import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Navigate, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { AdultoAltaPage } from "./AdultoAltaPage";
import { useAdultoAltaUnidadesQuery } from "../hooks/useAdultosQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({
    data: { adulto: { id: 9, persona: 77 }, asignacion: { id: 3, unidad: 12, rol: "ASISTENTE" } },
  }),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useAdultosQueries", () => ({ useAdultoAltaUnidadesQuery: vi.fn() }));
vi.mock("../hooks/useAdultosMutations", () => ({ useAdultoAltaMutation: vi.fn(() => mutation) }));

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

function renderPage(path = "/app/personas/adultos/nuevo") {
  const router = createMemoryRouter([
    {
      path: "/app/personas/adultos/nuevo",
      element: <AdultoAltaPage />,
    },
    {
      path: "/app/personas/adultos/nuevo-dirigente",
      element: <Navigate to="/app/personas/adultos/nuevo" replace />,
    },
    {
      path: "/app/personas/adultos/nuevo-guiadora",
      element: <Navigate to="/app/personas/adultos/nuevo" replace />,
    },
    { path: "/app/personas/adultos/:adultoId", element: <p>Ficha del adulto</p> },
  ], { initialEntries: [path] });
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
}

async function fillIdentity({ certificate = true }: { certificate?: boolean } = {}) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("RUT"), "12.345.678-5");
  await user.type(screen.getByLabelText("Nombres"), "Nueva");
  await user.type(screen.getByLabelText("Apellidos"), "Dirigente");
  await user.type(screen.getByLabelText("Fecha de nacimiento"), "1995-05-05");
  await user.type(screen.getByLabelText("Dirección"), "Calle Scout 1");
  await user.type(screen.getByLabelText("Teléfono"), "+56911111111");
  if (certificate) {
    await user.type(screen.getByLabelText("Vigente hasta (opcional)"), "2030-01-01");
    await user.upload(
      screen.getByLabelText("Certificado PDF (opcional)"),
      new File(["%PDF-1.4"], "certificado.pdf", { type: "application/pdf" }),
    );
  }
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

  it("renders the unified guiadora and dirigente page", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Nueva guiadora / dirigente" })).toBeInTheDocument();
    expect(screen.getByText(/perfil se asignará automáticamente según el sexo/)).toBeInTheDocument();
    expect(
      screen.getByText(/activar la cuenta no otorga acceso operativo hasta contar con un certificado vigente/i),
    ).toBeInTheDocument();
    expect([...((screen.getByLabelText("Sexo") as HTMLSelectElement).options)].map((option) => option.value)).toEqual(["M", "F"]);
    expect(screen.getByText("Volver")).toBeInTheDocument();
  });

  it.each(["nuevo-dirigente", "nuevo-guiadora"])(
    "redirects the legacy %s route to the unified form",
    async (legacyPath) => {
      renderPage(`/app/personas/adultos/${legacyPath}`);
      expect(
        await screen.findByRole("heading", { name: "Nueva guiadora / dirigente" }),
      ).toBeInTheDocument();
    },
  );

  it("only offers the cargos authorized for the selected unit", async () => {
    renderPage();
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
    renderPage();
    const unitSelect = screen.getByLabelText("Unidad autorizada") as HTMLSelectElement;
    await user.selectOptions(unitSelect, "20");
    const roleSelect = screen.getByLabelText("Cargo en la unidad") as HTMLSelectElement;
    await user.selectOptions(roleSelect, "RESPONSABLE");
    await user.selectOptions(unitSelect, "12");
    await waitFor(() => expect(roleSelect.value).toBe("ASISTENTE"));
  });

  it("submits the flat contract without a client-controlled profile", async () => {
    renderPage();
    const user = await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));
    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        unidad: 12,
        rol_unidad: "ASISTENTE",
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
    expect(payload).not.toHaveProperty("rol_principal");
    await screen.findByText("Ficha del adulto");
  });

  it("creates an adult with a pending certificate when both fields are omitted", async () => {
    renderPage();
    const user = await fillIdentity({ certificate: false });
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));

    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(mutation.mutateAsync).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("certificado_inhabilidades");
    expect(payload).not.toHaveProperty("certificado_vigencia_hasta");
  });

  it("requires the certificate PDF and date together", async () => {
    renderPage();
    const user = await fillIdentity({ certificate: false });
    await user.type(screen.getByLabelText("Vigente hasta (opcional)"), "2030-01-01");
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));

    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    expect((await screen.findAllByText("El certificado y su fecha deben informarse juntos.")).length)
      .toBeGreaterThanOrEqual(1);
  });

  it("submits the female sex without a profile and lets the API derive it", async () => {
    const user = userEvent.setup();
    renderPage();
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Sexo"), "F");
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "20");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));
    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sexo: "F", unidad: 20 }),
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
    renderPage();
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));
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
    renderPage();
    await fillIdentity();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "20");
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));
    expect(
      (await screen.findAllByText("La unidad ya tiene una persona responsable.")).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("requires a unit before submitting", async () => {
    const user = userEvent.setup();
    renderPage();
    await fillIdentity();
    await user.click(screen.getByRole("button", { name: "Crear guiadora / dirigente" }));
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
    renderPage();
    expect(
      screen.getByText("No tienes unidades autorizadas para registrar dirigentes o guiadoras."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear guiadora / dirigente" })).not.toBeInTheDocument();
  });

  it("reports when the authorized units cannot be loaded", () => {
    vi.mocked(useAdultoAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: true,
      data: undefined,
    } as never);
    renderPage();
    expect(
      screen.getByText("No fue posible cargar tus unidades autorizadas. Intenta nuevamente."),
    ).toBeInTheDocument();
  });
});
