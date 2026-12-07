import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { AdultoRolFormPage } from "./AdultoRolFormPage";
import { SubgrupoFormPage } from "./SubgrupoFormPage";

vi.mock("../hooks/useStructuralMutations", () => ({
  useAdultoRolCommand: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useResponsableRelevoCommand: () => ({ isPending: false, mutate: vi.fn() }),
  useSubgrupoCommand: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("../hooks/useStructuralQueries", () => ({
  useAdultoRolQuery: () => ({ isLoading: false, isError: false }),
  useAdultoRolesQuery: () => ({ data: { data: [] } }),
  useOptionPageLoader: () => vi.fn(),
  useOptionQuery: () => ({ data: { data: [] } }),
  useSubgrupoQuery: () => ({ isLoading: false, isError: false }),
}));

vi.mock("../hooks/useUnidadesQuery", () => ({
  useUnidadDetailQuery: () => ({
    isLoading: false,
    isError: false,
    data: {
      data: { id: 7 },
      meta: { permissions: { can_create_subgroup: true } },
    },
  }),
}));

vi.mock("../hooks/useServerErrors", () => ({
  useServerErrors: () => ({ errors: [], handle: vi.fn() }),
}));

describe("structural create page back navigation", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  });

  it.each([
    [
      "subgrupo",
      "/app/unidades/:unidadId/subgrupos/nuevo",
      "/app/unidades/7/subgrupos/nuevo",
      <SubgrupoFormPage />,
    ],
    [
      "adulto",
      "/app/unidades/:unidadId/adultos/nuevo",
      "/app/unidades/7/adultos/nuevo",
      <AdultoRolFormPage />,
    ],
  ])("returns a new %s form to its unit", async (_resource, routePath, initialEntry, element) => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: routePath, element },
        { path: "/app/unidades/7", element: <h1>Unidad 7</h1> },
      ],
      { initialEntries: [initialEntry] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.click(await screen.findByRole("link", { name: /volver/i }));

    expect(await screen.findByRole("heading", { name: "Unidad 7" })).toBeInTheDocument();
  });

  it("confirms discarding a new subgroup before returning to its unit", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: "/app/unidades/:unidadId/subgrupos/nuevo",
          element: <SubgrupoFormPage />,
        },
        { path: "/app/unidades/7", element: <h1>Unidad 7</h1> },
      ],
      { initialEntries: ["/app/unidades/7/subgrupos/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.type(await screen.findByLabelText("Nombre"), "Manada Norte");
    await user.click(screen.getByRole("button", { name: /volver/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByRole("heading", { name: "Unidad 7" })).toBeInTheDocument();
  });
});
