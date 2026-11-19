import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import { BeneficiarioApoderadoExistentePage } from "./BeneficiarioApoderadoExistentePage";
import {
  useBeneficiarioAltaApoderadosQuery,
  useBeneficiarioAltaUnidadesQuery,
} from "./usePersonasQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 77 } } }),
  isPending: false,
}));

vi.mock("../../api/errors", () => ({
  toApiError: (error: unknown) => error,
}));
vi.mock("./usePersonasQueries", () => ({
  useBeneficiarioAltaUnidadesQuery: vi.fn(),
  useBeneficiarioAltaApoderadosQuery: vi.fn(),
}));
vi.mock("./usePersonasMutations", () => ({
  useBeneficiarioExistenteAltaMutation: vi.fn(() => mutation),
}));

const units = [
  { id: 4, nombre: "Pumas", grupo_nombre: "Norte", rama_nombre: "Tropa", estado: "ACTIVA" },
  { id: 5, nombre: "Lobos", grupo_nombre: "Sur", rama_nombre: "Manada", estado: "ACTIVA" },
];
const guardian = {
  id: 31,
  nombre_completo: "Ana Apoderada",
};

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: "/app/personas/beneficiarios/nuevo-con-apoderado", element: <BeneficiarioApoderadoExistentePage /> },
      { path: "/app/personas/beneficiarios/:id", element: <p>Ficha del beneficiario</p> },
    ],
    { initialEntries: ["/app/personas/beneficiarios/nuevo-con-apoderado"] },
  );
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
}

async function fillBeneficiario(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("RUT"), "11.111.111-1");
  await user.type(screen.getByLabelText("Nombres"), "Nina");
  await user.type(screen.getByLabelText("Apellidos"), "Scout");
  await user.type(screen.getByLabelText("Fecha de nacimiento"), "2012-01-01");
  await user.type(screen.getByLabelText("Dirección"), "Calle Norte 1");
  await user.type(screen.getByLabelText("Teléfono"), "+56911111111");
  await user.type(screen.getByLabelText("Correo"), "nina@example.test");
  await user.type(screen.getByLabelText("Fecha de ingreso"), "2026-01-01");
}

describe("BeneficiarioApoderadoExistentePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutation.mutateAsync.mockResolvedValue({ data: { beneficiario: { id: 77 } } });
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: units },
    } as never);
    vi.mocked(useBeneficiarioAltaApoderadosQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: [guardian], meta: { previous: null, next: null } },
    } as never);
  });

  it("loads authorized units and queries guardians for the selected unit", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByRole("option", { name: /Pumas · Norte · Tropa/ })).toHaveValue("4");
    expect(useBeneficiarioAltaApoderadosQuery).toHaveBeenCalledWith(0, "", 1);

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");

    expect(useBeneficiarioAltaApoderadosQuery).toHaveBeenLastCalledWith(4, "", 1);
    expect(screen.getByText("Rama derivada: Tropa.")).toBeInTheDocument();
  });

  it("shows guardian names only and clears the selected guardian when the unit changes", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByRole("radio", { name: "Ana Apoderada" }));
    expect(screen.getByRole("radio", { name: "Ana Apoderada" })).toBeChecked();
    expect(screen.queryByText("22.222.222-2")).not.toBeInTheDocument();
    expect(screen.queryByText("+56922222222")).not.toBeInTheDocument();
    expect(screen.queryByText("ana@example.test")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "5");

    expect(useBeneficiarioAltaApoderadosQuery).toHaveBeenLastCalledWith(5, "", 1);
    expect(screen.getByRole("radio", { name: "Ana Apoderada" })).not.toBeChecked();
  });

  it("submits only the selected guardian id and permitted beneficiary and relation fields", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillBeneficiario(user);
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByRole("radio", { name: "Ana Apoderada" }));
    await user.selectOptions(screen.getByLabelText("Parentesco"), "TUTOR");
    await user.type(screen.getByLabelText("Fecha de autorización"), "2026-01-02");
    await user.click(screen.getByLabelText("Autoriza salidas a terreno"));
    await user.click(screen.getByRole("button", { name: "Crear beneficiario" }));

    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      unidad: 4,
      beneficiario: {
        rut: "11.111.111-1",
        nombres: "Nina",
        apellidos: "Scout",
        fecha_nacimiento: "2012-01-01",
        sexo: "M",
        direccion: "Calle Norte 1",
        telefono: "+56911111111",
        email: "nina@example.test",
        fecha_ingreso: "2026-01-01",
      },
      apoderado: 31,
      parentesco: "TUTOR",
      autoriza_salidas_terreno: true,
      fecha_autorizacion: "2026-01-02",
    });
    const payload = mutation.mutateAsync.mock.calls[0][0];
    expect(payload).not.toHaveProperty("rama");
    expect(payload).not.toHaveProperty("estado");
    expect(payload).not.toHaveProperty("rut");
    expect(payload).not.toHaveProperty("telefono");
    expect(payload).not.toHaveProperty("email");
    expect(await screen.findByText("Ficha del beneficiario")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows server field errors", async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockRejectedValueOnce({
      error: {
        message: "Datos inválidos",
        details: { beneficiario: { rut: ["RUT inválido"] }, apoderado: ["Apoderado no autorizado"] },
      },
    });
    renderPage();

    await fillBeneficiario(user);
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByRole("radio", { name: "Ana Apoderada" }));
    await user.click(screen.getByRole("button", { name: "Crear beneficiario" }));

    expect(await screen.findByText("RUT inválido", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Apoderado no autorizado", { selector: "p" })).toBeInTheDocument();
  });

  it.each([
    ["loading", { isLoading: true, isError: false }, "status", "Cargando apoderados…"],
    ["error", { isLoading: false, isError: true }, "alert", "No fue posible cargar los apoderados autorizados."],
    ["empty", { isLoading: false, isError: false, data: { data: [], meta: { previous: null, next: null } } }, "status", "No hay apoderados autorizados que coincidan con la búsqueda."],
  ])("communicates guardian %s states and search changes", async (_state, query, role, message) => {
    const user = userEvent.setup();
    vi.mocked(useBeneficiarioAltaApoderadosQuery).mockReturnValue(query as never);
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Selecciona una unidad para buscar apoderados.");
    expect(screen.getByLabelText("Buscar por nombre")).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    expect(screen.getByText(message)).toHaveAttribute("role", role);

    await user.type(screen.getByLabelText("Buscar por nombre"), "Ana");
    expect(useBeneficiarioAltaApoderadosQuery).toHaveBeenLastCalledWith(4, "Ana", 1);
  });
});
