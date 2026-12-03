import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import type { ApoderadoBeneficiarioListItem, ApoderadoDetail } from "../../../../api/personasApi";
import { ApoderadoBeneficiariosManagerPage } from "./ApoderadoBeneficiariosManagerPage";
import {
  useApoderadoAltaBeneficiariosPageLoader,
  useApoderadoBeneficiariosQuery,
  useApoderadoDetailQuery,
} from "../hooks/useApoderadosQueries";
import { useBeneficiarioAltaUnidadesQuery } from "../../beneficiarios/hooks/useBeneficiariosQueries";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({ data: { beneficiario: { id: 8 } } }),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../../../../shared/forms/AsyncOptionSelect", () => ({
  AsyncOptionSelect: ({
    label,
    onChange,
    error,
    placeholder,
  }: {
    label: string;
    onChange: (id: number) => void;
    error?: string;
    placeholder?: string;
  }) => (
    <div>
      <button type="button" aria-label={label} onClick={() => onChange(7)}>
        {placeholder ?? "Buscar"}
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  ),
}));
vi.mock("../hooks/useApoderadosQueries", () => ({
  useApoderadoDetailQuery: vi.fn(),
  useApoderadoBeneficiariosQuery: vi.fn(),
  useApoderadoAltaBeneficiariosPageLoader: vi.fn(),
}));
vi.mock("../../beneficiarios/hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioAltaUnidadesQuery: vi.fn(),
}));
vi.mock("../hooks/useApoderadosMutations", () => ({
  useApoderadoBeneficiariosMutation: vi.fn(() => mutation),
  useBajaApoderadoBeneficiarioMutation: vi.fn(() => ({
    mutateAsync: vi.fn(),
    isPending: false,
  })),
}));
vi.mock("../../beneficiarios/hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioExistenteAltaMutation: vi.fn(() => mutation),
}));

const relation: ApoderadoBeneficiarioListItem = {
  id: 13,
  apoderado: 9,
  apoderado_persona_nombre: "Ana María Rojas Soto",
  beneficiario: 8,
  beneficiario_persona_nombre: "Ben Uno",
  beneficiario_persona_estado: "ACTIVO",
  beneficiario_unidad_nombre: "Pumas",
  beneficiario_rama_nombre: "Tropa",
  parentesco: "MADRE",
  autoriza_salidas_terreno: true,
  fecha_autorizacion: "2026-01-01",
};

const apoderadoDetail: ApoderadoDetail = {
  id: 9,
  persona: {
    id: 42,
    nombres: "Ana María",
    apellidos: "Rojas Soto",
    estado: "ACTIVO",
  },
  es_miembro_comite: false,
  rol_comite: "",
};

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/app/personas/apoderados/:apoderadoId/beneficiarios",
        element: <ApoderadoBeneficiariosManagerPage />,
      },
    ],
    { initialEntries: ["/app/personas/apoderados/9/beneficiarios"] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("ApoderadoBeneficiariosManagerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApoderadoDetailQuery).mockReturnValue({
      data: { success: true, message: "OK", data: apoderadoDetail, meta: { permissions: { can_manage_beneficiaries: true } } },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useApoderadoBeneficiariosQuery).mockReturnValue({
      data: { success: true, message: "OK", data: [relation], meta: { count: 1, next: null, previous: null } },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useApoderadoAltaBeneficiariosPageLoader).mockReturnValue(
      vi.fn().mockResolvedValue({ options: [], hasMore: false }),
    );
    vi.mocked(useBeneficiarioAltaUnidadesQuery).mockReturnValue({
      data: { data: [] },
      isLoading: false,
      isError: false,
    } as never);
  });

  it("muestra el listado y las gestiones de beneficiadores del apoderado", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Gestionar beneficiarios" })).toBeInTheDocument();
    expect(screen.getByText("Apoderado")).toBeInTheDocument();
    expect(screen.getByText("Ana María Rojas Soto")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Beneficiarios" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ben Uno" })).toHaveAttribute(
      "href",
      "/app/personas/beneficiarios/8",
    );
    expect(screen.getByText("Pumas")).toBeInTheDocument();
    expect(screen.getByText("Tropa")).toBeInTheDocument();
    expect(screen.getByText("MADRE")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vincular beneficiario existente" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear nuevo beneficiario" })).toBeInTheDocument();
  });

  it("no expone las gestiones sin la capacidad de administrar beneficiarios", async () => {
    vi.mocked(useApoderadoDetailQuery).mockReturnValue({
      data: { success: true, message: "OK", data: apoderadoDetail, meta: { permissions: { can_manage_beneficiaries: false } } },
      isLoading: false,
      isError: false,
    } as never);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Gestionar beneficiarios" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular beneficiario existente" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear nuevo beneficiario" })).not.toBeInTheDocument();
  });

  it("vincula un beneficiario existente al apoderado seleccionado", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Beneficiarios" });

    await user.click(screen.getByRole("button", { name: "Vincular beneficiario existente" }));
    await user.click(screen.getByRole("button", { name: "Buscar beneficiario" }));
    await user.click(screen.getByRole("button", { name: "Vincular beneficiario" }));

    await vi.waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      apoderado: 9,
      beneficiario: 7,
      parentesco: "MADRE",
      autoriza_salidas_terreno: false,
    });
  });
});
