import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { AdultoEdicionPage } from "./AdultoEdicionPage";
import { useAdultoEdicionQuery } from "../hooks/useAdultosQueries";
import { useResponsableRelevoCommand } from "../../../unidades/hooks/useStructuralMutations";
import {
  useAdultoAsignacionOpcionesQuery,
  useAdultoRolesQuery,
} from "../../../unidades/hooks/useStructuralQueries";

const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const relevo = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useAdultosQueries", () => ({ useAdultoEdicionQuery: vi.fn() }));
vi.mock("../hooks/useAdultosMutations", () => ({ useAdultoEdicionMutation: vi.fn(() => mutation) }));
vi.mock("../../../unidades/hooks/useStructuralQueries", () => ({
  useAdultoAsignacionOpcionesQuery: vi.fn(),
  useAdultoRolesQuery: vi.fn(),
}));
vi.mock("../../../unidades/hooks/useStructuralMutations", () => ({
  useResponsableRelevoCommand: vi.fn(() => relevo),
}));

const edition = {
  isLoading: false,
  isError: false,
  data: {
    data: {
      persona: { nombres: "Ana", apellidos: "Rojas", telefono: "111" },
      adulto: { rol_principal: "GUIADORA" },
      asignaciones: [{
        id: 8,
        unidad: 4,
        unidad_nombre: "Manada Lince",
        rol: "COLABORADOR",
      }],
    },
    meta: {
      permissions: {
        can_edit_contact: true,
        can_edit_role: true,
        can_manage_adult_assignments: true,
      },
      roles_editables: ["GUIADORA", "DIRIGENTE"],
      catalogos: {
        cargos_unidad: [
          { value: "RESPONSABLE", label: "Responsable" },
          { value: "ASISTENTE", label: "Asistente" },
          { value: "COLABORADOR", label: "Colaborador" },
        ],
      },
    },
  },
};
const destinations = {
  isLoading: false,
  isError: false,
  data: {
    data: [{
      id: 12, nombre: "Tropa Puma", grupo_nombre: "Grupo Norte", rama_nombre: "Tropa",
      roles_permitidos: ["ASISTENTE", "COLABORADOR"],
    }],
  },
};

function renderPage() {
  const router = createMemoryRouter([
    { path: "/app/personas/adultos/:adultoId/editar", element: <AdultoEdicionPage /> },
    { path: "/app/personas/adultos/:adultoId", element: <p>Ficha del adulto</p> },
  ], { initialEntries: ["/app/personas/adultos/7/editar"] });
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("AdultoEdicionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutation.mutateAsync.mockResolvedValue({});
    mutation.isPending = false;
    vi.mocked(useAdultoEdicionQuery).mockReturnValue(edition as never);
    vi.mocked(useAdultoAsignacionOpcionesQuery).mockReturnValue(destinations as never);
    vi.mocked(useAdultoRolesQuery).mockReturnValue({ data: { data: [] } } as never);
    vi.mocked(useResponsableRelevoCommand).mockReturnValue(relevo as never);
  });

  it("muestra únicamente los campos permitidos y consulta destinos solo con capacidad", () => {
    renderPage();
    expect(screen.getByLabelText("Teléfono")).toHaveValue("111");
    expect(screen.queryByLabelText("Nombres")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Rol principal")).toHaveValue("GUIADORA");
    expect(useAdultoAsignacionOpcionesQuery).toHaveBeenCalledWith(7, true);
  });

  it("precarga y envía la dirección cuando el backend concede edición de contacto", async () => {
    const user = userEvent.setup();
    vi.mocked(useAdultoEdicionQuery).mockReturnValue({
      ...edition,
      data: {
        ...edition.data,
        data: {
          ...edition.data.data,
          persona: {
            ...edition.data.data.persona,
            direccion: "Calle Uno 123",
          },
        },
      },
    } as never);
    renderPage();

    const direccion = screen.getByLabelText("Dirección");
    expect(direccion).toHaveValue("Calle Uno 123");
    await user.clear(direccion);
    await user.type(direccion, "Calle Dos 456");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({
      persona: { direccion: "Calle Dos 456" },
    }));
  });

  it("envía el cambio de unidad junto con los demás cambios autorizados", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.clear(screen.getByLabelText("Teléfono"));
    await user.type(screen.getByLabelText("Teléfono"), "222");
    await user.selectOptions(screen.getByLabelText("Rol principal"), "DIRIGENTE");
    await user.click(screen.getByText("Asignaciones de unidad"));
    expect(screen.getByText("Manada Lince")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Cambiar la unidad actual"));
    expect(screen.getAllByLabelText("Cargo en la unidad")[0]).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "12");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({
      persona: { telefono: "222" },
      adulto: { rol_principal: "DIRIGENTE" },
      asignacion: { unidad: 12, rol: "ASISTENTE" },
    }));
  });

  it("envía el cambio de cargo sin crear ni mover otra asignación", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText("Asignaciones de unidad"));
    await user.selectOptions(screen.getByLabelText("Cargo en la unidad"), "ASISTENTE");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({
      asignaciones: [{ id: 8, rol: "ASISTENTE" }],
    }));
  });

  it("sends the photo selected through the dropzone only when authorized", async () => {
    const user = userEvent.setup();
    vi.mocked(useAdultoEdicionQuery).mockReturnValue({
      ...edition,
      data: {
        ...edition.data,
        meta: {
          ...edition.data.meta,
          permissions: { ...edition.data.meta.permissions, can_replace_photo: true },
        },
      },
    } as never);
    renderPage();
    const photo = new File(["image"], "retrato.png", { type: "image/png" });

    await user.upload(screen.getByLabelText("Foto"), photo);
    expect(await screen.findByText("retrato.png")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({ foto: photo }));
  });

  it("preselecciona la primera unidad autorizada y un cargo permitido al cambiar unidad", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText("Asignaciones de unidad"));
    await user.click(screen.getByLabelText("Cambiar la unidad actual"));

    await waitFor(() => {
      expect(screen.getByLabelText("Unidad autorizada")).toHaveValue("12");
      expect(screen.getAllByLabelText("Cargo en la unidad")[1]).toHaveValue("ASISTENTE");
    });
  });

  it("no expone una asignación cuando el backend no concede la capacidad", () => {
    vi.mocked(useAdultoEdicionQuery).mockReturnValue({
      ...edition,
      data: { ...edition.data, meta: { ...edition.data.meta, permissions: { can_edit_contact: true } } },
    } as never);
    renderPage();
    expect(screen.queryByText("Asignaciones de unidad")).not.toBeInTheDocument();
    expect(useAdultoAsignacionOpcionesQuery).toHaveBeenCalledWith(7, false);
  });

  it("ofrece asignar una unidad cuando el adulto aún no tiene asignación", async () => {
    const user = userEvent.setup();
    vi.mocked(useAdultoEdicionQuery).mockReturnValue({
      ...edition,
      data: {
        ...edition.data,
        data: { ...edition.data.data, asignaciones: [] },
      },
    } as never);
    renderPage();

    await user.click(screen.getByText("Asignaciones de unidad"));
    expect(screen.getByRole("heading", { name: "Asignar unidad" })).toBeInTheDocument();
    expect(screen.getByLabelText("Asignar una unidad")).toBeInTheDocument();
  });

  it("muestra el error anidado de una asignación existente", async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockRejectedValue({
      error: {
        message: "No se pudo actualizar.",
        details: { asignaciones: [{ rol: ["Este cargo no está disponible."] }] },
      },
    });
    renderPage();
    await user.click(screen.getByText("Asignaciones de unidad"));
    await user.selectOptions(screen.getByLabelText("Cargo en la unidad"), "ASISTENTE");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(
      await screen.findAllByText("Este cargo no está disponible."),
    ).toHaveLength(2);
  });
});
