import { fireEvent, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { getUnidades } from "../../../api/unidadesApi";
import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { UnidadesPage } from "./UnidadesPage";
import { AuthContext } from "../../auth/session/AuthContext";

vi.mock("../../../api/unidadesApi", () => ({ getUnidades: vi.fn() }));

describe("UnidadesPage", () => {
  it("uses Lobatos assets and shows edit only for the API-authorized unit", async () => {
    const unit = {
      grupo: 2,
      grupo_nombre: "Grupo We Lemu",
      rama: 45,
      rama_nombre: " Lobatos ",
      tipo_composicion: "MIXTA",
      estado: "ACTIVA",
      cupo_maximo: 32,
    };
    vi.mocked(getUnidades).mockResolvedValueOnce({
      success: true,
      message: "OK",
      data: [
        { ...unit, id: 10, nombre: "Manada A" },
        { ...unit, id: 11, nombre: "Manada B" },
      ],
      meta: {
        count: 2,
        next: null,
        previous: null,
        permissions: {
          "10": { can_edit: true },
          "11": { can_edit: false },
        },
      },
    });
    renderWithQueryClient(
      <AuthContext
        value={{
          status: "authenticated",
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          user: {
            id: 1,
            username: "staff",
            email: "",
            first_name: "",
            last_name: "",
            is_staff: true,
            is_superuser: false,
            persona_id: 1,
            responsable_grupo_ids: [],
            unidad_roles: [],
            is_apoderado: false,
          },
        }}
      >
        <MemoryRouter>
          <UnidadesPage />
        </MemoryRouter>
      </AuthContext>,
    );
    const card = await screen.findByRole("article", { name: "Manada A" });
    expect(within(card).getByRole("heading", { level: 4 })).toHaveTextContent(
      "Manada A",
    );
    expect(within(card).getByText("Rama Lobatos")).toBeInTheDocument();
    expect(
      within(card).getByRole("img", { name: "Logo de Rama Lobatos" }),
    ).toHaveAttribute("src", "/images/logo_lobatos.jpg");
    expect(
      card.querySelector('img[src="/images/banner_lobatos.jpg"]'),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: "Ingresar" }),
    ).toHaveAttribute("href", "/app/unidades/10");
    expect(
      within(card).getByRole("link", { name: "Editar unidad Manada A" }),
    ).toHaveAttribute("href", "/app/unidades/10/editar");
    expect(
      screen.queryByRole("link", { name: "Editar unidad Manada B" }),
    ).not.toBeInTheDocument();
    expect(getUnidades).toHaveBeenCalled();
  });

  it("renders accessible unit data", async () => {
    vi.mocked(getUnidades).mockResolvedValueOnce({
      success: true,
      message: "OK",
      data: [
        {
          id: 1,
          grupo: 2,
          grupo_nombre: "Grupo We Lemu",
          rama: 3,
          rama_nombre: "Tropa",
          nombre: "Tropa A",
          tipo_composicion: "MIXTA",
          estado: "ACTIVA",
          cupo_maximo: 32,
        },
      ],
    });
    renderWithQueryClient(
      <AuthContext
        value={{
          status: "authenticated",
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          user: {
            id: 1,
            username: "staff",
            email: "",
            first_name: "",
            last_name: "",
            is_staff: true,
            is_superuser: false,
            persona_id: 1,
            responsable_grupo_ids: [],
            unidad_roles: [],
            is_apoderado: false,
          },
        }}
      >
        <MemoryRouter>
          <UnidadesPage />
        </MemoryRouter>
      </AuthContext>,
    );
    expect(await screen.findByText("Tropa A")).toBeInTheDocument();
    expect(screen.getByText("Rama Tropa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ingresar" })).toHaveAttribute(
      "href",
      "/app/unidades/1",
    );
    expect(
      screen.queryByRole("link", { name: /Editar unidad/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Logo de Rama" })).toHaveAttribute(
      "src",
      "/images/scout.jpg",
    );
    expect(screen.getByLabelText("Nombre de unidad")).toHaveAttribute(
      "placeholder",
      "Buscar por nombre",
    );
    expect(screen.queryByLabelText("Grupo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Rama")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nombre de unidad"), {
      target: { value: "Tropa" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(getUnidades).toHaveBeenLastCalledWith({ search: "Tropa" });
  });

  it("shows the new unit action inside the hero for authorized users", async () => {
    vi.mocked(getUnidades).mockResolvedValueOnce({
      success: true,
      message: "OK",
      data: [],
    });
    renderWithQueryClient(
      <AuthContext
        value={{
          status: "authenticated",
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          user: {
            id: 1,
            username: "responsable",
            email: "",
            first_name: "",
            last_name: "",
            is_staff: false,
            is_superuser: false,
            persona_id: 1,
            responsable_grupo_ids: [4],
            unidad_roles: [],
            is_apoderado: false,
          },
        }}
      >
        <MemoryRouter>
          <UnidadesPage />
        </MemoryRouter>
      </AuthContext>,
    );

    await screen.findByRole("heading", { name: "Unidades" });
    const action = screen.getByRole("link", { name: "Nueva Unidad" });
    expect(action).toHaveAttribute("href", "/app/unidades/nueva");
    expect(action.closest(".data-list-hero-actions")).not.toBeNull();
  });

  it("does not show the new unit action to unauthorized users", async () => {
    vi.mocked(getUnidades).mockResolvedValueOnce({
      success: true,
      message: "OK",
      data: [],
    });
    renderWithQueryClient(
      <AuthContext
        value={{
          status: "authenticated",
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          user: {
            id: 1,
            username: "unidad",
            email: "",
            first_name: "",
            last_name: "",
            is_staff: false,
            is_superuser: false,
            persona_id: 1,
            responsable_grupo_ids: [],
            unidad_roles: [{ unidad_id: 4, rol: "ASISTENTE" }],
            is_apoderado: false,
          },
        }}
      >
        <MemoryRouter>
          <UnidadesPage />
        </MemoryRouter>
      </AuthContext>,
    );

    await screen.findByRole("heading", { name: "Unidades" });
    expect(
      screen.queryByRole("link", { name: "Nueva Unidad" }),
    ).not.toBeInTheDocument();
  });
});
