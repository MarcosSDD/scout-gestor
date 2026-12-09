import { screen, waitFor } from "@testing-library/react";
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
        path: "/app/personas/apoderados",
        children: [
          { index: true, element: <h1>Listado de apoderados</h1> },
          { path: ":apoderadoId", element: <h1>Ficha</h1> },
          { path: ":apoderadoId/editar", element: <ApoderadoFormPage /> },
        ],
      },
    ],
    { initialEntries: ["/app/personas/apoderados/9/editar"] },
  );
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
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

  it("saves to the explicit apoderado detail route", async () => {
    const user = userEvent.setup();
    const { router } = renderPage();

    expect(await screen.findByRole("heading", { name: "Ben Uno" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Identidad" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Contacto" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nombres")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("Autoriza salidas a terreno"));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      relaciones: [{ id: 13, autoriza_salidas_terreno: false }],
    });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/app/personas/apoderados/9"),
    );
    expect(screen.getByRole("heading", { name: "Ficha" })).toBeInTheDocument();
  });

  it("saves the authorized identity, contact, and relationship fields together", async () => {
    vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: {
          persona: {
            rut: "12.345.678-5",
            nombres: "Patricia",
            apellidos: "Apoderada",
            fecha_nacimiento: "1980-01-01",
            sexo: "F",
            direccion: "Dirección anterior",
            telefono: "111",
            email: "patricia@example.test",
          },
          relaciones: [
            {
              id: 13,
              beneficiario: {
                id: 8,
                nombres: "Ben",
                apellidos: "Uno",
              },
              parentesco: "MADRE",
              autoriza_salidas_terreno: false,
              fecha_autorizacion: null,
            },
            {
              id: 14,
              beneficiario: {
                id: 9,
                nombres: "Ana",
                apellidos: "Dos",
                unidad_nombre: "Lobatos",
                rama_nombre: "Manada",
              },
              parentesco: "PADRE",
              autoriza_salidas_terreno: false,
              fecha_autorizacion: null,
            },
          ],
        },
        meta: {
          permissions: {
            can_edit: true,
            can_edit_identity: true,
            can_edit_contact: true,
            can_edit_relationships: true,
          },
        },
      },
      isLoading: false,
      isError: false,
    } as never);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(/Puedes actualizar estas relaciones dentro del mismo grupo/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ana Dos" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ana Dos" })).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("RUT"));
    await user.type(screen.getByLabelText("RUT"), "76.543.210-3");
    await user.clear(await screen.findByLabelText("Nombres"));
    await user.type(screen.getByLabelText("Nombres"), "Patricia Actualizada");
    await user.clear(screen.getByLabelText("Correo"));
    await user.type(screen.getByLabelText("Correo"), "actualizada@example.test");
    await user.selectOptions(screen.getAllByLabelText("Parentesco")[1], "TUTOR");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      persona: {
        rut: "76.543.210-3",
        nombres: "Patricia Actualizada",
        email: "actualizada@example.test",
      },
      relaciones: [{ id: 14, parentesco: "TUTOR" }],
    });
  });
});
