import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { getRamas } from "../../../api/catalogosApi";
import {
  getGrupoOptions,
  getUnidad,
  patchUnidad,
  patchUnidadBranding,
} from "../../../api/unidadesApi";
import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { UnidadFormPage } from "./UnidadFormPage";

vi.mock("../../../api/unidadesApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../api/unidadesApi")>();
  return {
    ...actual,
    getUnidad: vi.fn(),
    getUnidades: vi.fn(),
    getGrupoOptions: vi.fn(),
    patchUnidad: vi.fn(),
    patchUnidadBranding: vi.fn(),
  };
});

vi.mock("../../../api/catalogosApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../api/catalogosApi")>();
  return { ...actual, getRamas: vi.fn() };
});

describe("UnidadFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  });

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
    expect(screen.getByRole("link", { name: /volver/i })).toHaveAttribute(
      "href",
      "/app/unidades",
    );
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
    expect(screen.getByRole("link", { name: /volver/i })).toHaveAttribute(
      "href",
      "/app/unidades/7",
    );
  });

  it("returns to the edited unit after discarding dirty changes", async () => {
    const user = userEvent.setup();
    vi.mocked(getRamas).mockResolvedValue({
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
        { path: "/app/unidades/7", element: <h1>Unidad 7</h1> },
      ],
      { initialEntries: ["/app/unidades/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await screen.findByRole("heading", { level: 1, name: "Editar unidad" });
    await user.clear(screen.getByLabelText("Nombre"));
    await user.type(screen.getByLabelText("Nombre"), "Unidad actualizada");
    await user.click(screen.getByRole("button", { name: /volver/i }));
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));

    expect(
      await screen.findByRole("heading", { name: "Unidad 7" }),
    ).toBeInTheDocument();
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

  it("shows the inactivation dialog when the server rejects linked people", async () => {
    const user = userEvent.setup();
    vi.mocked(getRamas).mockResolvedValue({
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
    vi.mocked(patchUnidad).mockRejectedValue({
      success: false,
      error: {
        code: "validation_error",
        message: "Datos inválidos",
        details: { estado: ["La unidad tiene vínculos activos."] },
        status: 400,
      },
    });

    const router = createMemoryRouter(
      [{ path: "/app/unidades/:unidadId/editar", element: <UnidadFormPage /> }],
      { initialEntries: ["/app/unidades/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await screen.findByRole("heading", { level: 1, name: "Editar unidad" });
    await user.selectOptions(screen.getByLabelText("Estado"), "INACTIVA");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(
      await screen.findByText(
        "No se puede inactivar la unidad. Existen dirigentes y/o beneficiarios vinculados a esta unidad. Primero debes resolver sus vínculos.",
      ),
    ).toBeInTheDocument();
    expect(patchUnidad).toHaveBeenCalledWith(7, expect.objectContaining({
      estado: "INACTIVA",
    }));
  });

  it("does not split an existing branding edit into structural and branding requests", async () => {
    const user = userEvent.setup();
    vi.mocked(getRamas).mockResolvedValue({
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
    vi.mocked(patchUnidad).mockRejectedValue({
      success: false,
      error: {
        code: "validation_error",
        message: "Datos inválidos",
        details: { logo: ["El archivo no es válido."] },
        status: 400,
      },
    });
    const router = createMemoryRouter(
      [{ path: "/app/unidades/:unidadId/editar", element: <UnidadFormPage /> }],
      { initialEntries: ["/app/unidades/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await screen.findByRole("heading", { level: 1, name: "Editar unidad" });
    const logo = new File(["logo"], "logo.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Logo"), logo);
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(patchUnidad).toHaveBeenCalledTimes(1);
    expect(patchUnidad).toHaveBeenCalledWith(7, expect.objectContaining({
      nombre: "Unidad Norte",
      logo,
    }));
    expect(patchUnidadBranding).not.toHaveBeenCalled();
  });
});
