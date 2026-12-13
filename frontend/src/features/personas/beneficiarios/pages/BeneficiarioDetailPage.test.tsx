import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import type { BeneficiarioDetail, RegistroProgresion } from "../../../../api/personasApi";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import {
  useBeneficiarioDeactivationMutation,
  useBeneficiarioReactivationMutation,
} from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioDetailQuery } from "../hooks/useBeneficiariosQueries";
import { useProgresionesQuery } from "../../progresiones/hooks/useProgresionesQueries";
import { BeneficiarioDetailPage } from "./BeneficiarioDetailPage";

vi.mock("../hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioDetailQuery: vi.fn(),
}));
vi.mock("../hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioDeactivationMutation: vi.fn(),
  useBeneficiarioReactivationMutation: vi.fn(),
}));
vi.mock("../../progresiones/hooks/useProgresionesQueries", () => ({
  useProgresionesQuery: vi.fn(),
}));
vi.mock("../../common/hooks/useAuthorizedPersonaPhoto", () => ({
  useAuthorizedPersonaPhoto: () => null,
  useAuthorizedPersonaCover: () => null,
}));

const detail: BeneficiarioDetail = {
  id: 9,
  persona: { id: 42, nombres: "Ana", apellidos: "Scout", estado: "ACTIVO" },
  unidad_nombre: "Manada",
  rama_nombre: "Lobatos",
  grupo_nombre: "Grupo Scout",
  fecha_ingreso: "2025-01-01",
};
const mutateAsync = vi.fn();
const reactivateMutateAsync = vi.fn();

function renderPage(entry = "/app/personas/beneficiarios/9") {
  const router = createMemoryRouter(
    [
      { path: "/app/personas/beneficiarios/:beneficiarioId", element: <BeneficiarioDetailPage /> },
      { path: "/app/personas/beneficiarios", element: <p>Listado de beneficiarios</p> },
    ],
    { initialEntries: [entry] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("BeneficiarioDetailPage deactivation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutateAsync.mockResolvedValue({});
    reactivateMutateAsync.mockResolvedValue({});
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: detail,
        meta: {
          permissions: { can_deactivate: true },
          deactivation: { apoderados_activos: 1, apoderados_que_se_deshabilitaran: 0 },
        },
      },
      isLoading: false,
      error: null,
    } as never);
    vi.mocked(useBeneficiarioDeactivationMutation).mockReturnValue({
      mutateAsync,
      isPending: false,
    } as never);
    vi.mocked(useBeneficiarioReactivationMutation).mockReturnValue({
      mutateAsync: reactivateMutateAsync,
      isPending: false,
    } as never);
    vi.mocked(useProgresionesQuery).mockReturnValue({
      data: { data: [], meta: { count: 0, next: null, previous: null } },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
  });

  it("only exposes the action when the API grants the capability", () => {
    renderPage();

    expect(screen.getByRole("button", { name: "Desactivar" })).toBeInTheDocument();
  });

  it("does not expose the action when the API denies the capability", () => {
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: { success: true, message: "OK", data: detail, meta: { permissions: {} } },
      isLoading: false,
      error: null,
    } as never);

    renderPage();

    expect(screen.queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
  });

  it("shows Activar only for an inactive beneficiary when the API authorizes it", async () => {
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: { ...detail, activo: false },
        meta: { permissions: { can_deactivate: true, can_reactivate: true } },
      },
      isLoading: false,
      error: null,
    } as never);
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activar" }));
    expect(reactivateMutateAsync).toHaveBeenCalledWith();
  });

  it("explains when associated guardians will also be deactivated", async () => {
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: detail,
        meta: {
          permissions: { can_deactivate: true },
          deactivation: { apoderados_activos: 2, apoderados_que_se_deshabilitaran: 1 },
        },
      },
      isLoading: false,
      error: null,
    } as never);
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Desactivar" }));

    expect(screen.getByText(/Se desactivarán 1 apoderado asociado/)).toBeInTheDocument();
    expect(screen.getByText(/Los demás apoderados se mantendrán vigentes/)).toBeInTheDocument();
  });

  it("requires a reason, communicates retained guardians, and redirects after success", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Desactivar" }));

    expect(screen.getByText("Los apoderados asociados se mantendrán vigentes.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aceptar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Indica el motivo");
    expect(mutateAsync).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Motivo de la desactivación"), "Cambio de ciudad");
    await user.click(screen.getByRole("button", { name: "Aceptar" }));

    expect(mutateAsync).toHaveBeenCalledWith({ motivo_baja: "Cambio de ciudad" });
    expect(await screen.findByText("Listado de beneficiarios")).toBeInTheDocument();
  });
});

describe("BeneficiarioDetailPage progressions", () => {
  beforeEach(() => {
    vi.mocked(useBeneficiarioDeactivationMutation).mockReturnValue({
      mutateAsync,
      isPending: false,
    } as never);
    vi.mocked(useBeneficiarioReactivationMutation).mockReturnValue({
      mutateAsync: reactivateMutateAsync,
      isPending: false,
    } as never);
  });

  it("shows a paginated progression section with creation and editing actions", () => {
    const registros: RegistroProgresion[] = [
      {
        id: 71,
        beneficiario: 9,
        ciclo: null,
        ciclo_resumen: null,
        fecha: "2026-12-06",
        tipo: "INICIO_CICLO",
        texto: "Definimos los desafíos del ciclo.",
        areas: [{ id: 1, codigo: "AFECTIVIDAD", nombre: "Afectividad", definicion: "", personaje_simbolo: "", lema: "" }],
      },
      {
        id: 70,
        beneficiario: 9,
        ciclo: null,
        ciclo_resumen: null,
        fecha: "2026-12-05",
        tipo: "DURANTE_CICLO",
        texto: "Avance semanal.",
        areas: [{ id: 2, codigo: "CREATIVIDAD", nombre: "Creatividad", definicion: "", personaje_simbolo: "", lema: "" }],
      },
      {
        id: 69,
        beneficiario: 9,
        ciclo: null,
        ciclo_resumen: null,
        fecha: "2026-12-04",
        tipo: "FINAL_CICLO",
        texto: "Cierre del ciclo.",
        areas: [{ id: 3, codigo: "CARACTER", nombre: "Carácter", definicion: "", personaje_simbolo: "", lema: "" }],
      },
    ];
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: detail,
        meta: { permissions: { can_manage_progression: true } },
      },
      isLoading: false,
      error: null,
    } as never);
    vi.mocked(useProgresionesQuery).mockReturnValue({
      data: { data: registros, meta: { count: 4, next: "?page=2", previous: null } },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    renderPage("/app/personas/beneficiarios/9#progresiones");

    expect(useProgresionesQuery).toHaveBeenCalledWith(9, { page: 1, page_size: 3 });
    expect(screen.getByRole("link", { name: "Registrar progreso" })).toHaveAttribute(
      "href", "/app/personas/beneficiarios/9/progresiones/nuevo",
    );
    expect(screen.getAllByRole("link", { name: /Editar .* del/i })).toHaveLength(3);
    expect(screen.getByRole("link", { name: /Editar Inicio de ciclo/i })).toHaveAttribute(
      "href", "/app/personas/beneficiarios/9/progresiones/71/editar",
    );
    expect(screen.getByText("Página 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Anterior/i })).toBeDisabled();
  });
});
