import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { useApoderadoEdicionMutation } from "../hooks/useApoderadosMutations";
import { useApoderadoEdicionQuery } from "../hooks/useApoderadosQueries";
import { ApoderadoFormPage } from "./ApoderadoFormPage";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useApoderadosQueries", () => ({ useApoderadoEdicionQuery: vi.fn() }));
vi.mock("../hooks/useApoderadosMutations", () => ({
  useApoderadoEdicionMutation: vi.fn(() => mutation),
}));

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/app/personas/apoderados/:apoderadoId",
        children: [
          { index: true, element: <h1>Ficha</h1> },
          { path: "editar", element: <ApoderadoFormPage /> },
        ],
      },
    ],
    { initialEntries: ["/app/personas/apoderados/9/editar"] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("ApoderadoFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApoderadoEdicionMutation).mockReturnValue(mutation as never);
    vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: {
          persona: {},
          relaciones: [
            {
              id: 13,
              beneficiario: {
                id: 8,
                nombres: "Ben",
                apellidos: "Uno",
                unidad_nombre: "Pumas",
                rama_nombre: "Tropa",
              },
              parentesco: "MADRE",
              autoriza_salidas_terreno: true,
              fecha_autorizacion: "2026-01-01",
            },
          ],
        },
        meta: {
          permissions: {
            can_edit: true,
            can_edit_identity: false,
            can_edit_contact: false,
            can_edit_relationships: true,
          },
        },
      },
      isLoading: false,
      isError: false,
    } as never);
  });

  it("renders and saves only the relationship supplied by the composed endpoint", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("heading", { name: "Ben Uno" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Identidad" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Contacto" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nombres")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("Autoriza salidas a terreno"));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      relaciones: [{ id: 13, autoriza_salidas_terreno: false }],
    });
  });
});
