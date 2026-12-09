import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import { AuthContext } from "../../../auth/session/AuthContext";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { applyAltaServerErrors } from "../../beneficiarios/forms/applyBeneficiarioAltaServerErrors";
import { applyBeneficiarioEdicionServerErrors } from "../../beneficiarios/forms/applyBeneficiarioEdicionServerErrors";
import { applyApoderadoEdicionServerErrors } from "../../apoderados/forms/applyApoderadoEdicionServerErrors";
import { AdultoFormPage } from "../../adultos/pages/AdultoFormPage";
import { AsignacionFormPage } from "../../beneficiarios/pages/AsignacionFormPage";
import { ApoderadoFormPage } from "../../apoderados/pages/ApoderadoFormPage";
import { BeneficiarioFormPage } from "../../beneficiarios/pages/BeneficiarioFormPage";
import { NuevoBeneficiarioPage } from "../../beneficiarios/pages/NuevoBeneficiarioPage";
import { PersonaFormPage } from "../../pages/PersonaFormPage";
import {
  useBeneficiarioAltaApoderadosPageLoader,
  useBeneficiarioAltaUnidadesQuery,
  useBeneficiarioDetailQuery,
  useBeneficiarioEdicionQuery,
} from "../../beneficiarios/hooks/useBeneficiariosQueries";
import { useApoderadoEdicionQuery } from "../../apoderados/hooks/useApoderadosQueries";
import { useAdultoDetailQuery } from "../../adultos/hooks/useAdultosQueries";
import {
  usePersonaDetailQuery,
  useRamasQuery,
} from "../hooks/usePersonaQueries";

const personaMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));
const altaMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 77 } } }),
  isPending: false,
}));
const altaExistenteMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 78 } } }),
  isPending: false,
}));
const beneficiarioEdicionMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));
const apoderadoEdicionMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));
const adultoMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));
const asignacionMutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));

vi.mock("../hooks/usePersonaQueries", () => ({
  usePersonaDetailQuery: vi.fn(),
  useRamasQuery: vi.fn(),
}));
vi.mock("../../beneficiarios/hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioDetailQuery: vi.fn(),
  useBeneficiarioEdicionQuery: vi.fn(),
  useBeneficiarioAltaUnidadesQuery: vi.fn(),
  useBeneficiarioAltaApoderadosPageLoader: vi.fn(() => async () => ({ options: [], hasMore: false })),
  useUnidadesSeleccionPageLoader: vi.fn(() => async () => ({ options: [], hasMore: false })),
}));
vi.mock("../../apoderados/hooks/useApoderadosQueries", () => ({
  useApoderadoEdicionQuery: vi.fn(),
}));
vi.mock("../../adultos/hooks/useAdultosQueries", () => ({
  useAdultoDetailQuery: vi.fn(),
}));
vi.mock("../hooks/usePersonaMutations", () => ({
  usePersonaMutation: vi.fn(() => personaMutation),
}));
vi.mock("../../beneficiarios/hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioEdicionMutation: vi.fn(() => beneficiarioEdicionMutation),
  useAsignacionMutation: vi.fn(() => asignacionMutation),
  useBeneficiarioAltaMutation: vi.fn(() => altaMutation),
  useBeneficiarioExistenteAltaMutation: vi.fn(() => altaExistenteMutation),
}));
vi.mock("../../apoderados/hooks/useApoderadosMutations", () => ({
  useApoderadoEdicionMutation: vi.fn(() => apoderadoEdicionMutation),
}));
vi.mock("../../adultos/hooks/useAdultosMutations", () => ({
  useCertificadoMutation: vi.fn(),
  useAdultoMutation: vi.fn(() => adultoMutation),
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
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
    personaMutation.mutateAsync.mockResolvedValue({});
    altaMutation.mutateAsync.mockResolvedValue({ data: { beneficiario: { id: 77 } } });
    altaExistenteMutation.mutateAsync.mockResolvedValue({ data: { beneficiario: { id: 78 } } });
    beneficiarioEdicionMutation.mutateAsync.mockResolvedValue({});
    apoderadoEdicionMutation.mutateAsync.mockResolvedValue({});
    adultoMutation.mutateAsync.mockResolvedValue({});
    asignacionMutation.mutateAsync.mockResolvedValue({});
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: [{ id: 4, nombre: "Pumas", grupo_nombre: "Norte", rama_nombre: "Tropa", estado: "ACTIVA" }],
      },
    } as never);
  });

  function renderEditableProfile() {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          id: 8, nombres: "Ana", apellidos: "Scout", fecha_nacimiento: "2000-01-01",
          sexo: "F", direccion: "Calle 1", telefono: "+56912345678", email: "ana@example.test",
        },
        meta: { permissions: { can_edit: true, can_edit_contact: true } },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter([
      { path: "/app/perfil/editar", element: <PersonaFormPage /> },
      { path: "/app/perfil", element: <h1>Mi perfil</h1> },
    ], { initialEntries: ["/app/perfil/editar"] });
    renderWithQueryClient(<AuthContext value={auth}><RouterProvider router={router} /></AuthContext>);
    return router;
  }

  it("permite seguir editando o descartar al salir de un formulario modificado", async () => {
    const user = userEvent.setup();
    const router = renderEditableProfile();
    await user.type(screen.getByLabelText("Dirección"), " nueva");
    await user.click(screen.getByRole("link", { name: "Volver" }));
    expect(await screen.findByRole("dialog", { name: "Cambios sin guardar" })).toHaveAttribute("open");
    expect(router.state.location.pathname).toBe("/app/perfil/editar");
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Dirección")).toHaveValue("Calle 1 nueva");
    expect(screen.getByRole("link", { name: "Volver" })).toHaveFocus();
    await user.type(screen.getByLabelText("Dirección"), " final");
    await user.click(screen.getByRole("link", { name: "Cancelar" }));
    await user.click(await screen.findByRole("button", { name: "Descartar cambios" }));
    expect(await screen.findByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
    expect(personaMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("sale tras guardar correctamente sin bloquear la navegación ni pedir descartar", async () => {
    const user = userEvent.setup();
    renderEditableProfile();
    await user.type(screen.getByLabelText("Dirección"), " nueva");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
    expect(personaMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("conserva los cambios y la confirmación de salida cuando falla el guardado", async () => {
    const user = userEvent.setup();
    personaMutation.mutateAsync.mockRejectedValueOnce(new Error("No se pudo guardar"));
    const router = renderEditableProfile();
    await user.type(screen.getByLabelText("Dirección"), " nueva");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(personaMutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(router.state.location.pathname).toBe("/app/perfil/editar");
    expect(screen.getByLabelText("Dirección")).toHaveValue("Calle 1 nueva");
    await user.click(screen.getByRole("link", { name: "Volver" }));
    expect(await screen.findByRole("dialog", { name: "Cambios sin guardar" })).toHaveAttribute("open");
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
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

  it("acepta un returnTo interno al abrir la edición desde otra ficha", () => {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 42, email: "" },
        meta: { permissions: { can_edit: true } },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/:personaId/editar", element: <PersonaFormPage /> }],
      {
        initialEntries: [
          "/app/personas/42/editar?returnTo=/app/personas/adultos/7",
        ],
      },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute(
      "href",
      "/app/personas/adultos/7",
    );
  });

  it("descarta un returnTo externo y vuelve dentro de la aplicación", () => {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 42, email: "" },
        meta: { permissions: { can_edit: true } },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/:personaId/editar", element: <PersonaFormPage /> }],
      {
        initialEntries: [
          "/app/personas/42/editar?returnTo=https://evil.example/steal",
        ],
      },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );
    const back = screen.getByRole("link", { name: "Volver" });
    expect(back).not.toHaveAttribute("href", "https://evil.example/steal");
    expect(back.getAttribute("href")).not.toContain("evil.example");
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

  it("permite restaurar imágenes propias con la capacidad de medios, sin permisos de identidad o contacto", async () => {
    const user = userEvent.setup();
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 8, nombres: "Ana", apellidos: "Scout" },
        meta: {
          permissions: {
            can_edit: false,
            can_edit_identity: false,
            can_edit_contact: false,
            can_replace_photo: true,
            can_replace_portada: true,
          },
        },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [
        { path: "/app/perfil/editar", element: <PersonaFormPage /> },
        { path: "/app/perfil", element: <h1>Mi perfil</h1> },
      ],
      { initialEntries: ["/app/perfil/editar"] },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );

    expect(screen.getByLabelText("Foto")).toBeInTheDocument();
    expect(screen.getByLabelText("Portada")).toBeInTheDocument();
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nombres")).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("Restaurar foto predeterminada"));
    await user.click(screen.getByLabelText("Restaurar portada predeterminada"));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(personaMutation.mutateAsync).toHaveBeenCalledWith({
      restaurar_foto: true,
      restaurar_portada: true,
    });
    expect(await screen.findByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
  });

  it("expone controles de imágenes al gestionar otra Persona cuando el backend autoriza", () => {
    vi.mocked(usePersonaDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 42, email: "otra@example.test" },
        meta: {
          permissions: {
            can_edit: true,
            can_edit_contact: true,
            can_replace_photo: true,
            can_replace_portada: true,
          },
        },
      },
    } as ReturnType<typeof usePersonaDetailQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/:personaId/editar", element: <PersonaFormPage /> }],
      { initialEntries: ["/app/personas/42/editar"] },
    );
    renderWithQueryClient(
      <AuthContext value={auth}>
        <RouterProvider router={router} />
      </AuthContext>,
    );

    expect(screen.getByLabelText("Correo")).toBeInTheDocument();
    expect(screen.getByLabelText("Foto")).toBeInTheDocument();
    expect(screen.getByLabelText("Portada")).toBeInTheDocument();
    expect(screen.getByLabelText("Restaurar foto predeterminada")).toBeInTheDocument();
    expect(screen.getByLabelText("Restaurar portada predeterminada")).toBeInTheDocument();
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

  it("alterna entre los paneles de apoderado sin perder el borrador nuevo", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/nuevo", element: <NuevoBeneficiarioPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.type(screen.getAllByLabelText("Nombres")[1], "Ana");
    const existingGuardianToggle = screen.getByRole("button", {
      name: "Vincular apoderado existente",
    });
    const newGuardianToggle = screen.getByRole("button", {
      name: "Crear nuevo apoderado",
    });
    expect(screen.getByText("Nuevo apoderado")).toBeInTheDocument();
    expect(newGuardianToggle).toHaveAttribute("aria-expanded", "true");
    expect(existingGuardianToggle).toHaveAttribute("aria-expanded", "false");
    await user.click(existingGuardianToggle);
    expect(existingGuardianToggle).toHaveAttribute("aria-expanded", "true");
    expect(newGuardianToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Apoderado existente")).toBeVisible();
    expect(screen.getByText("Nuevo apoderado")).not.toBeVisible();
    await user.click(newGuardianToggle);
    expect(screen.getAllByLabelText("Nombres")[1]).toHaveValue("Ana");
  });

  it("envía el apoderado seleccionado al cambiar al panel de vínculo", async () => {
    const user = userEvent.setup();
    vi.mocked(useBeneficiarioAltaApoderadosPageLoader).mockReturnValue(
      async () => ({
        options: [{ value: 31, label: "Ana Apoderada" }],
        hasMore: false,
      }),
    );
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/nuevo", element: <NuevoBeneficiarioPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/nuevo"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await user.type(screen.getAllByLabelText("RUT")[0], "11.111.111-1");
    await user.type(screen.getAllByLabelText("Nombres")[0], "Nina");
    await user.type(screen.getAllByLabelText("Apellidos")[0], "Scout");
    await user.type(screen.getAllByLabelText("Fecha de nacimiento")[0], "2012-01-01");
    await user.type(screen.getAllByLabelText("Dirección")[0], "Calle Norte 1");
    await user.type(screen.getAllByLabelText("Teléfono")[0], "+56911111111");
    await user.type(screen.getByLabelText("Fecha de ingreso"), "2026-01-01");
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByRole("button", { name: "Vincular apoderado existente" }));
    await user.click(screen.getByLabelText("Buscar por nombre"));
    await user.click(screen.getByRole("option", { name: "Ana Apoderada" }));
    await user.click(screen.getByRole("button", { name: "Crear beneficiario" }));

    await waitFor(() => expect(altaExistenteMutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ unidad: 4, apoderado: 31 }),
    ));
    expect(altaMutation.mutateAsync).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/app/personas/beneficiarios/78");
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

  it("muestra RUT y unidad autorizada, y envía solo los cambios compuestos permitidos", async () => {
    const user = userEvent.setup();
    vi.mocked(useBeneficiarioEdicionQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          persona: {
            rut: "12.345.678-5", nombres: "Nina", nombre_social: "Nina Sol", apellidos: "Scout", fecha_nacimiento: "2012-01-01", sexo: "F",
            direccion: "Calle privada", telefono: "+56911111111", email: "nina@example.test",
          },
          beneficiario: { fecha_ingreso: "2020-01-01" },
          unidades_disponibles: [
            { id: 8, nombre: "Pumas", rama: { id: 2, nombre: "Tropa" } },
            { id: 9, nombre: "Lobos", rama: { id: 3, nombre: "Caminantes" } },
          ],
          contexto: {
            rama: { id: 2, nombre: "Tropa" },
            unidad: { id: 8, nombre: "Pumas" },
          },
        },
        meta: { permissions: { can_edit_identity: true, can_edit_contact: false, can_edit_profile_data: true, can_reassign_unit: true } },
      },
    } as ReturnType<typeof useBeneficiarioEdicionQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/:beneficiarioId/editar", element: <BeneficiarioFormPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    await vi.waitFor(() => expect(screen.getByLabelText("Nombres")).toHaveValue("Nina"));
    expect(screen.getByLabelText("RUT")).toHaveValue("12.345.678-5");
    expect(screen.getByLabelText("Nombre social (opcional)")).toHaveValue("Nina Sol");
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(screen.getAllByText("Tropa").some((element) => element.tagName === "DD")).toBe(true);
    expect(screen.getAllByText("Pumas").some((element) => element.tagName === "DD")).toBe(true);
    expect(screen.getByLabelText("Unidad autorizada")).toHaveValue("8");
    expect(screen.getByRole("option", { name: "Lobos · Caminantes" })).toHaveValue("9");
    await user.clear(screen.getByLabelText("Nombres"));
    await user.type(screen.getByLabelText("Nombres"), "Nina María");
    await user.clear(screen.getByLabelText("RUT"));
    await user.type(screen.getByLabelText("RUT"), "9.876.543-2");
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "9");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await vi.waitFor(() => expect(beneficiarioEdicionMutation.mutateAsync).toHaveBeenCalledWith({
      persona: { rut: "9.876.543-2", nombres: "Nina María" },
      beneficiario: { unidad: 9 },
    }));
  });

  it("no muestra el selector de unidad cuando el backend no autoriza la reasignación", async () => {
    vi.mocked(useBeneficiarioEdicionQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          persona: { rut: "12.345.678-5", nombres: "Nina" },
          beneficiario: { fecha_ingreso: "2020-01-01" },
          unidades_disponibles: [{ id: 9, nombre: "Lobos", rama: { id: 3, nombre: "Caminantes" } }],
          contexto: {
            rama: { id: 2, nombre: "Tropa" },
            unidad: { id: 8, nombre: "Pumas" },
          },
        },
        meta: { permissions: { can_edit_identity: true, can_edit_profile_data: true, can_reassign_unit: false } },
      },
    } as ReturnType<typeof useBeneficiarioEdicionQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/:beneficiarioId/editar", element: <BeneficiarioFormPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(await screen.findByLabelText("RUT")).toHaveValue("12.345.678-5");
    expect(screen.queryByLabelText("Unidad autorizada")).not.toBeInTheDocument();
  });

  it("identifies an unassigned branch and unit instead of rendering empty fields", async () => {
    vi.mocked(useBeneficiarioEdicionQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          persona: {},
          beneficiario: {},
          contexto: {
            rama: { id: null, nombre: null },
            unidad: { id: null, nombre: null },
          },
        },
        meta: { permissions: {} },
      },
    } as ReturnType<typeof useBeneficiarioEdicionQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/:beneficiarioId/editar", element: <BeneficiarioFormPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/7/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(await screen.findByText("Sin rama asignada")).toBeInTheDocument();
    expect(screen.getByText("Sin unidad asignada")).toBeInTheDocument();
  });

  it("preloads the current branch and unit for reassignment", async () => {
    const user = userEvent.setup();
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          id: 7,
          persona: { id: 2, nombres: "Nina", apellidos: "Scout" },
          rama_actual: 2,
          rama_nombre: "Tropa",
          unidad: 8,
          unidad_nombre: "Pumas",
        },
        meta: { permissions: { can_reassign_unit: true } },
      },
    } as ReturnType<typeof useBeneficiarioDetailQuery>);
    vi.mocked(useRamasQuery).mockReturnValue({
      data: { data: [{ id: 2, nombre: "Tropa" }, { id: 3, nombre: "Caminantes" }] },
      isLoading: false,
    } as ReturnType<typeof useRamasQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/beneficiarios/:beneficiarioId/asignacion", element: <AsignacionFormPage /> }],
      { initialEntries: ["/app/personas/beneficiarios/7/asignacion"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(await screen.findByRole("heading", { name: "Asignación actual" })).toBeInTheDocument();
    expect(screen.getAllByText("Tropa").some((element) => element.tagName === "DD")).toBe(true);
    expect(screen.getAllByText("Pumas").some((element) => element.tagName === "DD")).toBe(true);
    expect(screen.getByLabelText("Rama")).toHaveValue("2");
    expect(screen.getByText("La rama y la unidad actuales ya están seleccionadas. Cámbialas solo si necesitas reasignar.")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Rama"), "3");
    expect(screen.getByLabelText("Rama")).toHaveValue("3");
    expect(document.querySelector('input[name="unidad"]')).toHaveValue("");
  });

  it("mapea errores anidados de la edición a los inputs seguros", () => {
    const setError = vi.fn();
    applyBeneficiarioEdicionServerErrors(
      {
        persona: { rut: ["RUT inválido"], email: ["Correo inválido"] },
        beneficiario: { fecha_ingreso: ["Fecha inválida"], unidad: ["Unidad inválida"] },
      },
      setError,
    );
    expect(setError).toHaveBeenCalledWith("persona.rut", { type: "server", message: "RUT inválido" });
    expect(setError).toHaveBeenCalledWith("persona.email", { type: "server", message: "Correo inválido" });
    expect(setError).toHaveBeenCalledWith("beneficiario.fecha_ingreso", { type: "server", message: "Fecha inválida" });
    expect(setError).toHaveBeenCalledWith("beneficiario.unidad", { type: "server", message: "Unidad inválida" });
  });

  it("edita únicamente los valores autorizados y modificados del apoderado", async () => {
    const user = userEvent.setup();
    vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: {
          persona: {
            nombres: "Ana", apellidos: "Apoderada", fecha_nacimiento: "1980-01-01", sexo: "F",
            direccion: "Dirección privada", telefono: "+56911111111", email: "ana@example.test",
          },
          relaciones: [{
            id: 12,
            beneficiario: { id: 44, nombres: "Nina", apellidos: "Scout", rama_nombre: "Tropa", unidad_nombre: "Pumas" },
            parentesco: "MADRE", autoriza_salidas_terreno: false, fecha_autorizacion: null,
          }],
        },
        meta: { permissions: { can_edit_identity: false, can_edit_contact: true, can_edit_relationships: true } },
      },
    } as unknown as ReturnType<typeof useApoderadoEdicionQuery>);
    const router = createMemoryRouter(
      [{ path: "/app/personas/apoderados/:apoderadoId/editar", element: <ApoderadoFormPage /> }],
      { initialEntries: ["/app/personas/apoderados/6/editar"] },
    );
    renderWithQueryClient(<AuthContext value={auth}><RouterProvider router={router} /></AuthContext>);

    await vi.waitFor(() => expect(screen.getByLabelText("Correo")).toHaveValue("ana@example.test"));
    expect(screen.queryByLabelText("Nombres")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nina Scout" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Teléfono"));
    await user.type(screen.getByLabelText("Teléfono"), "+56922222222");
    await user.selectOptions(screen.getByLabelText("Parentesco"), "TUTOR");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await vi.waitFor(() => expect(apoderadoEdicionMutation.mutateAsync).toHaveBeenCalledWith({
      persona: { telefono: "+56922222222" },
      relaciones: [{ id: 12, parentesco: "TUTOR" }],
    }));
    const payload = apoderadoEdicionMutation.mutateAsync.mock.calls[0][0];
    expect(payload).not.toHaveProperty("relaciones.0.beneficiario");
  });

  it("mapea errores de identidad y relación al input correspondiente", () => {
    const setError = vi.fn();
    applyApoderadoEdicionServerErrors(
      {
        persona: { rut: ["RUT inválido"] },
        relaciones: [{ fecha_autorizacion: ["Fecha obligatoria"] }],
      },
      setError,
    );
    expect(setError).toHaveBeenCalledWith("persona.rut", {
      type: "server", message: "RUT inválido",
    });
    expect(setError).toHaveBeenCalledWith("relaciones.0.fecha_autorizacion", {
      type: "server", message: "Fecha obligatoria",
    });
  });

  it("ofrece solo los perfiles editables y guarda el perfil elegido", async () => {
    const user = userEvent.setup();
    vi.mocked(useAdultoDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 9, persona: { id: 42 }, rol_principal: "GUIADORA" },
        meta: {
          permissions: { can_edit: true },
          roles_editables: ["DIRIGENTE", "GUIADORA", "COLABORADOR"],
        },
      },
    } as ReturnType<typeof useAdultoDetailQuery>);
    const router = createMemoryRouter(
      [
        {
          path: "/app/personas/adultos/:adultoId/editar",
          element: <AdultoFormPage />,
        },
        { path: "/app/personas/adultos/:adultoId", element: <p>Ficha del adulto</p> },
      ],
      { initialEntries: ["/app/personas/adultos/9/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    const select = screen.getByLabelText("Rol principal") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([
      "DIRIGENTE",
      "GUIADORA",
      "COLABORADOR",
    ]);
    expect(select.value).toBe("GUIADORA");
    await user.selectOptions(select, "COLABORADOR");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await vi.waitFor(() =>
      expect(adultoMutation.mutateAsync).toHaveBeenCalledWith({
        rol_principal: "COLABORADOR",
      }),
    );
    await screen.findByText("Ficha del adulto");
  });

  it("deniega la edición cuando el backend no expone perfiles editables", () => {
    vi.mocked(useAdultoDetailQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        data: { id: 9, persona: { id: 42 }, rol_principal: "GUIADORA" },
        meta: { permissions: { can_edit: true }, roles_editables: [] },
      },
    } as never);
    const router = createMemoryRouter(
      [
        {
          path: "/app/personas/adultos/:adultoId/editar",
          element: <AdultoFormPage />,
        },
      ],
      { initialEntries: ["/app/personas/adultos/9/editar"] },
    );
    renderWithQueryClient(<RouterProvider router={router} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El backend no permite editar esta ficha.",
    );
    expect(
      screen.queryByRole("button", { name: "Guardar cambios" }),
    ).not.toBeInTheDocument();
  });
});
