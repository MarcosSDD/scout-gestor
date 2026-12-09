import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import type { BeneficiarioDetail } from "../../../../api/personasApi";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import {
  useBeneficiarioDeactivationMutation,
  useBeneficiarioReactivationMutation,
} from "../hooks/useBeneficiariosMutations";
import { useBeneficiarioDetailQuery } from "../hooks/useBeneficiariosQueries";
import { BeneficiarioDetailPage } from "./BeneficiarioDetailPage";

vi.mock("../hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioDetailQuery: vi.fn(),
}));
vi.mock("../hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioDeactivationMutation: vi.fn(),
  useBeneficiarioReactivationMutation: vi.fn(),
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

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: "/app/personas/beneficiarios/:beneficiarioId", element: <BeneficiarioDetailPage /> },
      { path: "/app/personas/beneficiarios", element: <p>Listado de beneficiarios</p> },
    ],
    { initialEntries: ["/app/personas/beneficiarios/9"] },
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
