import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import { PersonaFormPage } from "./PersonaForms";
import { usePersonaDetailQuery } from "./usePersonasQueries";

const personaMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));

vi.mock("./usePersonasQueries", () => ({
  usePersonaDetailQuery: vi.fn(),
  useBeneficiarioDetailQuery: vi.fn(),
  useAdultoDetailQuery: vi.fn(),
}));
vi.mock("./usePersonasMutations", () => ({
  usePersonaMutation: vi.fn(() => personaMutation),
  useBeneficiarioMutation: vi.fn(),
  useAsignacionMutation: vi.fn(),
  useCertificadoMutation: vi.fn(),
  useRamasQuery: vi.fn(),
  useUnidadesSeleccionQuery: vi.fn(),
}));

const auth = {
  status: "authenticated" as const,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  user: {
    id: 1,
    username: "apoderado",
    email: "",
    first_name: "",
    last_name: "",
    is_staff: false,
    is_superuser: false,
    persona_id: 8,
    responsable_grupo_ids: [],
    unidad_roles: [],
    is_apoderado: true,
  },
};

describe("PersonaFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    personaMutation.mutateAsync.mockResolvedValue({});
  });

  it("usa la persona autenticada y vuelve al perfil en la ruta de edición propia", () => {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 8, email: "guardian@example.test" },
        meta: { permissions: { can_edit_contact: true } },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/perfil/editar", element: <PersonaFormPage /> }],
      { initialEntries: ["/app/perfil/editar"] },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );
    expect(usePersonaDetailQuery).toHaveBeenCalledWith(8);
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute(
      "href",
      "/app/perfil",
    );
    expect(screen.getByLabelText("Correo")).toBeInTheDocument();
    expect(screen.queryByLabelText("Estado")).not.toBeInTheDocument();
  });

  it("muestra solo las categorías permitidas y nunca envía estado", async () => {
    const user = userEvent.setup();
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          id: 8,
          nombres: "Ana",
          apellidos: "Scout",
          fecha_nacimiento: "2000-01-01",
          sexo: "F",
          direccion: "Calle 1",
          telefono: "+56912345678",
          email: "ana@example.test",
          estado: "INACTIVO",
        },
        meta: {
          permissions: {
            can_edit: true,
            can_edit_identity: true,
            can_edit_contact: false,
            can_replace_photo: false,
          },
        },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/8/editar", element: <PersonaFormPage /> }],
      { initialEntries: ["/app/personas/8/editar"] },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );

    expect(screen.getByLabelText("Nombres")).toHaveValue("Ana");
    expect(screen.getByLabelText("Apellidos")).toBeInTheDocument();
    expect(screen.getByLabelText("Sexo")).toHaveValue("F");
    expect(screen.getByRole("option", { name: "Masculino" })).toHaveValue("M");
    expect(screen.getByRole("option", { name: "Femenino" })).toHaveValue("F");
    expect(screen.getByRole("option", { name: "No binario" })).toHaveValue("NB");
    expect(screen.getByRole("option", { name: "Otro" })).toHaveValue("OT");
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Teléfono")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Foto")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Estado")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Sexo"), "NB");
    expect(screen.getByLabelText("Sexo")).toHaveValue("NB");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(personaMutation.mutateAsync).toHaveBeenCalledWith({
      nombres: "Ana",
      apellidos: "Scout",
      fecha_nacimiento: "2000-01-01",
      sexo: "NB",
    });
    expect(personaMutation.mutateAsync.mock.calls[0][0]).not.toHaveProperty(
      "estado",
    );
  });

  it("muestra denegación del backend y no un formulario vacío", () => {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 8, nombres: "Ana" },
        meta: { permissions: { can_edit: false } },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/8/editar", element: <PersonaFormPage /> }],
      { initialEntries: ["/app/personas/8/editar"] },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El backend no permite editar esta ficha.",
    );
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
  });
});
