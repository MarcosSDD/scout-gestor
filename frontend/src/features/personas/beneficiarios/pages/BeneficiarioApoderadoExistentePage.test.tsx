import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { BeneficiarioApoderadoExistentePage } from "./BeneficiarioApoderadoExistentePage";
import {
  useBeneficiarioAltaApoderadosPageLoader,
  useBeneficiarioAltaUnidadesQuery,
} from "../hooks/useBeneficiariosQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 77 } } }),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({
  toApiError: (error: unknown) => error,
}));
vi.mock("../hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioAltaUnidadesQuery: vi.fn(),
  useBeneficiarioAltaApoderadosPageLoader: vi.fn(),
}));
vi.mock("../hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioExistenteAltaMutation: vi.fn(() => mutation),
}));
vi.mock("../../../../shared/forms/AsyncOptionSelect", () => ({
  AsyncOptionSelect: ({
    label,
    value,
    onChange,
    loadPage,
    disabled,
    error,
    hint,
  }: {
    label: string;
    value: number | null;
    onChange: (id: number, option: { value: number; label: string }) => void;
    loadPage: (
      search: string,
      page: number,
    ) => Promise<{ options: { value: number; label: string }[]; hasMore: boolean }>;
    disabled?: boolean;
    error?: string;
    hint?: string;
  }) => {
    const [options, setOptions] = useState<{ value: number; label: string }[]>(
      [],
    );
    const load = async (search: string) => {
      const result = await loadPage(search, 1);
      setOptions(result.options);
    };
    return (
      <div>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={() => void load("")}
        >
          Abrir {label}
        </button>
        <input
          aria-label="Buscar en apoderados"
          disabled={disabled}
          onChange={(event) => void load(event.target.value)}
        />
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value, option)}
          >
            {option.label}
          </button>
        ))}
        {value ? <output aria-label="Apoderado seleccionado">{value}</output> : null}
        {hint ? <small>{hint}</small> : null}
        {error ? <p role="alert">{error}</p> : null}
      </div>
    );
  },
}));

const units = [
  { id: 4, nombre: "Pumas", grupo_nombre: "Norte", rama_nombre: "Tropa", estado: "ACTIVA" },
  { id: 5, nombre: "Lobos", grupo_nombre: "Sur", rama_nombre: "Manada", estado: "ACTIVA" },
];
const guardian = {
  id: 31,
  nombre_completo: "Ana Apoderada",
};

const loadApoderados = vi.fn().mockResolvedValue({
  options: [{ value: guardian.id, label: guardian.nombre_completo }],
  hasMore: false,
});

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
    loadApoderados.mockResolvedValue({
      options: [{ value: guardian.id, label: guardian.nombre_completo }],
      hasMore: false,
    });
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      isLoading: false,
      isError: false,
      data: { data: units },
    } as never);
    vi.mocked(useBeneficiarioAltaApoderadosPageLoader).mockReturnValue(
      loadApoderados,
    );
  });

  it("loads authorized units and keeps guardian search disabled until a unit is selected", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByRole("option", { name: /Pumas · Norte · Tropa/ })).toHaveValue("4");
    expect(useBeneficiarioAltaApoderadosPageLoader).toHaveBeenCalledWith(0);
    expect(screen.getByLabelText("Buscar por nombre")).toBeDisabled();
    expect(
      screen.getByText("Selecciona una unidad para buscar apoderados."),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");

    expect(useBeneficiarioAltaApoderadosPageLoader).toHaveBeenLastCalledWith(4);
    expect(screen.getByLabelText("Buscar por nombre")).toBeEnabled();
    expect(screen.getByText("Rama derivada: Tropa.")).toBeInTheDocument();
  });

  it("searches all guardians and selects one without exposing contact data", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByLabelText("Buscar por nombre"));
    expect(loadApoderados).toHaveBeenCalledWith("", 1);

    await user.type(screen.getByLabelText("Buscar en apoderados"), "Ana");
    expect(loadApoderados).toHaveBeenLastCalledWith("Ana", 1);

    await user.click(screen.getByRole("button", { name: "Ana Apoderada" }));

    expect(screen.getByLabelText("Apoderado seleccionado")).toHaveTextContent("31");
    expect(screen.queryByText("22.222.222-2")).not.toBeInTheDocument();
    expect(screen.queryByText("+56922222222")).not.toBeInTheDocument();
    expect(screen.queryByText("ana@example.test")).not.toBeInTheDocument();
  });

  it("keeps the selected guardian when the destination unit changes", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByLabelText("Buscar por nombre"));
    await user.click(screen.getByRole("button", { name: "Ana Apoderada" }));
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "5");

    expect(useBeneficiarioAltaApoderadosPageLoader).toHaveBeenLastCalledWith(5);
    expect(screen.getByLabelText("Apoderado seleccionado")).toHaveTextContent("31");
  });

  it("submits only the selected guardian id and permitted beneficiary and relation fields", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillBeneficiario(user);
    await user.selectOptions(screen.getByLabelText("Unidad autorizada"), "4");
    await user.click(screen.getByLabelText("Buscar por nombre"));
    await user.click(screen.getByRole("button", { name: "Ana Apoderada" }));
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
    await user.click(screen.getByLabelText("Buscar por nombre"));
    await user.click(screen.getByRole("button", { name: "Ana Apoderada" }));
    await user.click(screen.getByRole("button", { name: "Crear beneficiario" }));

    expect(await screen.findByText("RUT inválido", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Apoderado no autorizado", { selector: "p" })).toBeInTheDocument();
  });
});
