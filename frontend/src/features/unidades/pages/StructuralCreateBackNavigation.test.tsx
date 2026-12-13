import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { AdultoRolFormPage } from "./AdultoRolFormPage";
import { MiembroFormPage } from "./MiembroFormPage";
import { SubgrupoFormPage } from "./SubgrupoFormPage";

const commands = vi.hoisted(() => ({
  subgrupoMutateAsync: vi.fn(),
}));
const fixtures = vi.hoisted(() => ({
  adultoRol: {
    data: { unidad: 7, adulto: 4, rol: "ASISTENTE" },
    meta: { permissions: { can_edit_role: true } },
  },
  subgrupo: {
    data: { id: 1, unidad: 7, nombre: "Manada Norte", lider_juvenil: null },
    meta: { permissions: { can_edit: true } },
  },
  miembro: {
    data: {
      id: 3,
      subgrupo: 1,
      subgrupo_nombre: "Manada Norte",
      beneficiario: 3,
      beneficiario_persona_nombre: "Alex Scout",
    },
    meta: { permissions: { can_reassign: true } },
  },
}));

vi.mock("../hooks/useStructuralMutations", () => ({
  useAdultoRolCommand: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useResponsableRelevoCommand: () => ({ isPending: false, mutate: vi.fn() }),
  useSubgrupoCommand: () => ({
    isPending: false,
    mutateAsync: commands.subgrupoMutateAsync,
  }),
  useMiembroCommand: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("../hooks/useStructuralQueries", () => ({
  useAdultoRolQuery: (id: number) => ({
    isLoading: false,
    isError: false,
    data: id ? fixtures.adultoRol : undefined,
  }),
  useAdultoRolesQuery: () => ({ data: { data: [] } }),
  useOptionPageLoader: () => vi.fn(),
  useOptionQuery: () => ({ data: { data: [] } }),
  useSubgrupoQuery: (id: number) => ({
    isLoading: false,
    isError: false,
    data: id ? fixtures.subgrupo : undefined,
  }),
  useMiembroQuery: (id: number) => ({
    isLoading: false,
    isError: false,
    data: id ? fixtures.miembro : undefined,
  }),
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

  it("returns a new member form to its unit", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: "/app/unidades/:unidadId/subgrupos/:subgrupoId/miembros/nuevo",
          element: <MiembroFormPage />,
        },
        { path: "/app/unidades/2", element: <h1>Unidad 2</h1> },
      ],
      { initialEntries: ["/app/unidades/2/subgrupos/1/miembros/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.click(await screen.findByRole("link", { name: /volver/i }));

    expect(await screen.findByRole("heading", { name: "Unidad 2" })).toBeInTheDocument();
  });

  it("returns an edited subgroup to its unit after saving", async () => {
    commands.subgrupoMutateAsync.mockResolvedValueOnce({ data: { unidad: 7 } });
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: "/app/unidades/subgrupos/:subgrupoId/editar",
          element: <SubgrupoFormPage />,
        },
        { path: "/app/unidades/7", element: <h1>Unidad 7</h1> },
      ],
      { initialEntries: ["/app/unidades/subgrupos/1/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.clear(await screen.findByLabelText("Nombre"));
    await user.type(screen.getByLabelText("Nombre"), "Manada Sur");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByRole("heading", { name: "Unidad 7" })).toBeInTheDocument();
  });
});

describe("structural edit page back navigation", () => {
  it.each([
    [
      "subgrupo",
      "/app/unidades/subgrupos/:subgrupoId/editar",
      "/app/unidades/subgrupos/1/editar",
      <SubgrupoFormPage />,
    ],
    [
      "adulto",
      "/app/unidades/adultos/:asignacionId/editar",
      "/app/unidades/adultos/1/editar",
      <AdultoRolFormPage />,
    ],
    [
      "integrante reasignado",
      "/app/unidades/miembros/:miembroId/reasignar",
      "/app/unidades/miembros/3/reasignar",
      <MiembroFormPage />,
    ],
  ])("returns an edited %s form to its unit", async (_resource, routePath, initialEntry, element) => {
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
});
