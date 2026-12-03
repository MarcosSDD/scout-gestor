import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { AdultoAsignacionPage } from "./AdultoAsignacionPage";
import { useAdultoDetailQuery } from "../hooks/useAdultosQueries";
import { useAdultoAsignacionOpcionesQuery } from "../../../unidades/hooks/useStructuralQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useAdultosQueries", () => ({ useAdultoDetailQuery: vi.fn() }));
vi.mock("../../../unidades/hooks/useStructuralQueries", () => ({
  useAdultoAsignacionOpcionesQuery: vi.fn(),
}));
vi.mock("../../../unidades/hooks/useStructuralMutations", () => ({
  useAdultoRolCommand: vi.fn(() => mutation),
}));

const detail = {
  isLoading: false,
  isError: false,
  data: {
    data: {
      id: 7,
      persona: { id: 42, nombres: "Ana", apellidos: "Rojas" },
      rol_principal: "GUIADORA",
    },
    meta: { permissions: { can_manage_adult_assignments: true } },
  },
};
const options = {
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

function renderPage(
  initialEntry = "/app/personas/adultos/7/asignaciones/nueva",
) {
  const router = createMemoryRouter(
    [
      {
        path: "/app/personas/adultos/:adultoId/asignaciones/nueva",
        element: <AdultoAsignacionPage />,
      },
      {
        path: "/app/personas/adultos/:adultoId",
        element: <p>Ficha del adulto</p>,
      },
    ],
    { initialEntries: [initialEntry] },
  );
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
}

describe("AdultoAsignacionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutation.mutateAsync.mockResolvedValue({});
    mutation.isPending = false;
    vi.mocked(useAdultoDetailQuery).mockReturnValue(detail as never);
    vi.mocked(useAdultoAsignacionOpcionesQuery).mockReturnValue(
      options as never,
    );
  });

  it("fija el adulto y ofrece solo unidades y cargos autorizados", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Asignar a unidad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ana Rojas")).toBeInTheDocument();
    expect(screen.queryByLabelText("Adulto")).not.toBeInTheDocument();
    expect(useAdultoAsignacionOpcionesQuery).toHaveBeenCalledWith(7);
    expect(
      screen.getByRole("option", { name: "Tropa Puma · Grupo Norte · Tropa" }),
    ).toBeInTheDocument();
  });

  it("envía el alta scoped y vuelve a la ficha del adulto", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.selectOptions(
      screen.getByLabelText("Cargo en la unidad"),
      "COLABORADOR",
    );
    await user.click(screen.getByRole("button", { name: "Crear asignación" }));

    await vi.waitFor(() =>
      expect(mutation.mutateAsync).toHaveBeenCalledWith({
        values: { unidad: 12, adulto: 7, rol: "COLABORADOR" },
      }),
    );
    await screen.findByText("Ficha del adulto");
  });

  it("reinicia un cargo que la nueva unidad no autoriza", async () => {
    const user = userEvent.setup();
    renderPage();

    const unitSelect = screen.getByLabelText("Unidad autorizada");
    await user.selectOptions(unitSelect, "20");
    const roleSelect = screen.getByLabelText("Cargo en la unidad");
    await user.selectOptions(roleSelect, "RESPONSABLE");
    await user.selectOptions(unitSelect, "12");

    await waitFor(() => expect(roleSelect).toHaveValue("ASISTENTE"));
  });

  it("deniega la asignación cuando el backend no la autoriza", () => {
    vi.mocked(useAdultoDetailQuery).mockReturnValue({
      ...detail,
      data: {
        ...detail.data,
        meta: { permissions: { can_manage_adult_assignments: false } },
      },
    } as never);
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El backend no permite asignar este adulto.",
    );
    expect(
      screen.queryByRole("button", { name: "Crear asignación" }),
    ).not.toBeInTheDocument();
  });

  it("explica cuando no hay unidades disponibles", () => {
    vi.mocked(useAdultoAsignacionOpcionesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: [] },
    } as never);
    renderPage();

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "No tienes unidades autorizadas para asignar a este adulto.",
    );
  });

  it("mapea el error de cargo del backend al campo declarado", async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockRejectedValueOnce({
      error: {
        status: 400,
        code: "error",
        message: "Request error",
        details: { rol: ["La unidad ya tiene una persona responsable."] },
      },
    });
    renderPage();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "20");
    await user.click(screen.getByRole("button", { name: "Crear asignación" }));

    expect(
      (await screen.findAllByText("La unidad ya tiene una persona responsable."))
        .length,
    ).toBeGreaterThanOrEqual(1);
  });
});
