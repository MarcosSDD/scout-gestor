import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import {
  applyAltaServerErrors,
  NuevoBeneficiarioPage,
  PersonaFormPage,
} from "./PersonaForms";
import {
  useBeneficiarioAltaUnidadesQuery,
  usePersonaDetailQuery,
} from "./usePersonasQueries";

const personaMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));
const altaMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 77 } } }),
  isPending: false,
}));

vi.mock("./usePersonasQueries", () => ({
  usePersonaDetailQuery: vi.fn(),
  useBeneficiarioDetailQuery: vi.fn(),
  useAdultoDetailQuery: vi.fn(),
  useBeneficiarioAltaUnidadesQuery: vi.fn(),
}));
vi.mock("./usePersonasMutations", () => ({
  usePersonaMutation: vi.fn(() => personaMutation),
  useBeneficiarioMutation: vi.fn(),
  useAsignacionMutation: vi.fn(),
  useCertificadoMutation: vi.fn(),
  useRamasQuery: vi.fn(),
  useUnidadesSeleccionQuery: vi.fn(),
  useBeneficiarioAltaMutation: vi.fn(() => altaMutation),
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
    altaMutation.mutateAsync.mockResolvedValue({ data: { beneficiario: { id: 77 } } });
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: [{ id: 4, nombre: "Pumas", grupo_nombre: "Norte", rama_nombre: "Tropa", estado: "ACTIVA" }],
      },
    } as never);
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

  it("envía contactos completos y navega con el id anidado del beneficiario", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/nuevo", element: <NuevoBeneficiarioPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    const names = screen.getAllByLabelText("Nombres");
    const surnames = screen.getAllByLabelText("Apellidos");
    const rut = screen.getAllByLabelText("RUT");
    const birthDates = screen.getAllByLabelText("Fecha de nacimiento");
    const addresses = screen.getAllByLabelText("Dirección");
    const phones = screen.getAllByLabelText("Teléfono");
    await user.type(rut[0], "11.111.111-1");
    await user.type(names[0], "Nina");
    await user.type(surnames[0], "Scout");
    await user.type(birthDates[0], "2012-01-01");
    await user.type(addresses[0], "Calle Norte 1");
    await user.type(phones[0], "+56911111111");
    await user.type(rut[1], "22.222.222-2");
    await user.type(names[1], "Ana");
    await user.type(surnames[1], "Apoderada");
    await user.type(birthDates[1], "1980-01-01");
    await user.type(addresses[1], "Calle Norte 2");
    await user.type(phones[1], "+56922222222");
    await user.type(screen.getByLabelText("Fecha de ingreso"), "2026-01-01");
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByRole("button", { name: "Crear beneficiario" }));

    await vi.waitFor(() => expect(altaMutation.mutateAsync).toHaveBeenCalled());
    expect(altaMutation.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
      unidad: 4,
      beneficiario: expect.objectContaining({ direccion: "Calle Norte 1", telefono: "+56911111111" }),
      apoderado: expect.objectContaining({ direccion: "Calle Norte 2", telefono: "+56922222222" }),
    }));
    const payload = altaMutation.mutateAsync.mock.calls[0][0];
    expect(payload).not.toHaveProperty("persona_id");
    expect(payload).not.toHaveProperty("user_id");
    expect(payload).not.toHaveProperty("estado");
    expect(payload).not.toHaveProperty("rama");
    expect(router.state.location.pathname).toBe("/app/personas/beneficiarios/77");
  });

  it("explica cuando no existen unidades autorizadas", () => {
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: [] },
    } as never);
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/nuevo", element: <NuevoBeneficiarioPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No tienes unidades autorizadas");
    expect(screen.queryByRole("button", { name: "Crear beneficiario" })).not.toBeInTheDocument();
  });

  it("mapea errores DRF anidados de RUT a cada input", () => {
    const setError = vi.fn();
    applyAltaServerErrors(
      {
        beneficiario: { rut: ["RUT inválido"] },
        apoderado: { rut: ["RUT duplicado"] },
      },
      setError,
    );
    expect(setError).toHaveBeenCalledWith("beneficiario.rut", {
      type: "server",
      message: "RUT inválido",
    });
    expect(setError).toHaveBeenCalledWith("apoderado.rut", {
      type: "server",
      message: "RUT duplicado",
    });
  });
});
