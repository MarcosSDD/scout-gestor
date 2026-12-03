import { screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { getRamas } from "../../../api/catalogosApi";
import { getGrupoOptions, getUnidad } from "../../../api/unidadesApi";
import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { UnidadFormPage } from "./UnidadFormPage";

vi.mock("../../../api/unidadesApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../api/unidadesApi")>();
  return {
    ...actual,
    getUnidad: vi.fn(),
    getUnidades: vi.fn(),
    getGrupoOptions: vi.fn(),
  };
});

vi.mock("../../../api/catalogosApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../api/catalogosApi")>();
  return { ...actual, getRamas: vi.fn() };
});

describe("UnidadFormPage", () => {
  it("renders the icon header and grouped fields", async () => {
    vi.mocked(getRamas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getUnidad).mockResolvedValue({
      success: true,
      message: "OK",
      data: {} as never,
      meta: {} as never,
    });
    vi.mocked(getGrupoOptions).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });

    const router = createMemoryRouter(
      [{ path: "/app/unidades/nueva", element: <UnidadFormPage /> }],
      { initialEntries: ["/app/unidades/nueva"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Nueva unidad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Contexto de la unidad")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Datos de la unidad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Cupo máximo")).toBeInTheDocument();
  });

  it("preloads the group label passed from its group detail link", async () => {
    vi.mocked(getRamas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getUnidad).mockResolvedValue({
      success: true,
      message: "OK",
      data: {} as never,
      meta: {} as never,
    });

    const router = createMemoryRouter(
      [{ path: "/app/unidades/nueva", element: <UnidadFormPage /> }],
      {
        initialEntries: [
          "/app/unidades/nueva?grupo_id=7&grupo_nombre=Grupo%20We%20Lemu",
        ],
      },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(await screen.findByText("Grupo We Lemu")).toBeInTheDocument();
  });

  it("muestra grupo y rama como datos fijos al editar", async () => {
    vi.mocked(getRamas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getGrupoOptions).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getUnidad).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 7,
        grupo: 1,
        grupo_nombre: "Grupo Norte",
        rama: 2,
        rama_nombre: "Manada",
        nombre: "Unidad Norte",
        tipo_composicion: "MIXTA",
        estado: "ACTIVA",
        cupo_maximo: 24,
      },
      meta: {
        permissions: { can_edit: true, can_manage_branding: true },
      } as never,
    });

    const router = createMemoryRouter(
      [
        {
          path: "/app/unidades/:unidadId/editar",
          element: <UnidadFormPage />,
        },
      ],
      { initialEntries: ["/app/unidades/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Editar unidad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Grupo Norte")).toBeInTheDocument();
    expect(screen.getByText("Manada")).toBeInTheDocument();
    expect(screen.getByLabelText("Logo")).toBeInTheDocument();
    expect(screen.getByLabelText("Portada")).toBeInTheDocument();
    expect(screen.queryByText(/no se puede cambiar/i)).not.toBeInTheDocument();
  });

  it("surfaces branch catalog errors instead of silently emptying options", async () => {
    vi.mocked(getRamas).mockRejectedValue(new Error("catalog unavailable"));
    vi.mocked(getGrupoOptions).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });

    const router = createMemoryRouter(
      [{ path: "/app/unidades/nueva", element: <UnidadFormPage /> }],
      { initialEntries: ["/app/unidades/nueva"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(
      await screen.findByText("No fue posible cargar las ramas."),
    ).toBeInTheDocument();
  });
});
