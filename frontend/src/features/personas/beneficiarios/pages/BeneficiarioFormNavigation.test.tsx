import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import {
  useAsignacionMutation,
  useBeneficiarioEdicionMutation,
} from "../hooks/useBeneficiariosMutations";
import {
  useBeneficiarioDetailQuery,
  useBeneficiarioEdicionQuery,
} from "../hooks/useBeneficiariosQueries";
import { AsignacionFormPage } from "./AsignacionFormPage";
import { BeneficiarioFormPage } from "./BeneficiarioFormPage";

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../../common/hooks/usePersonaQueries", () => ({
  useRamasQuery: vi.fn(() => ({ data: { data: [] }, isLoading: false })),
}));
vi.mock("../hooks/useBeneficiariosQueries", () => ({
  useBeneficiarioEdicionQuery: vi.fn(),
  useBeneficiarioDetailQuery: vi.fn(),
  useUnidadesSeleccionPageLoader: vi.fn(() => vi.fn()),
}));
vi.mock("../hooks/useBeneficiariosMutations", () => ({
  useBeneficiarioEdicionMutation: vi.fn(),
  useAsignacionMutation: vi.fn(),
}));

const mutation = { mutateAsync: vi.fn(), isPending: false };
const detailPath = "/app/personas/beneficiarios/9";

function renderEditPage() {
  const router = createMemoryRouter(
    [
      { path: "/app/personas/beneficiarios/:beneficiarioId/editar", element: <BeneficiarioFormPage /> },
      { path: detailPath, element: <h1>Ficha del beneficiario</h1> },
    ],
    { initialEntries: [`${detailPath}/editar`] },
  );
  return { router, ...renderWithQueryClient(<RouterProvider router={router} />) };
}

function renderAssignmentPage() {
  const router = createMemoryRouter(
    [
      { path: "/app/personas/beneficiarios/:beneficiarioId/asignacion", element: <AsignacionFormPage /> },
      { path: detailPath, element: <h1>Ficha del beneficiario</h1> },
    ],
    { initialEntries: [`${detailPath}/asignacion`] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("beneficiary form navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
    vi.mocked(useBeneficiarioEdicionMutation).mockReturnValue(mutation as never);
    vi.mocked(useAsignacionMutation).mockReturnValue(mutation as never);
    vi.mocked(useBeneficiarioEdicionQuery).mockReturnValue({
      data: {
        data: {
          persona: { telefono: "123" },
          beneficiario: {},
          contexto: { unidad: { id: 3, nombre: "Manada" }, rama: { nombre: "Lobatos" } },
          unidades_disponibles: [],
        },
        meta: { permissions: { can_edit_contact: true } },
      },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: {
        data: {
          rama_actual: 1,
          rama_nombre: "Lobatos",
          unidad: 3,
          unidad_nombre: "Manada",
        },
        meta: { permissions: { can_reassign_unit: true } },
      },
      isLoading: false,
      isError: false,
    } as never);
  });

  it("uses the beneficiary detail as the explicit return destination for edit and assignment", async () => {
    const editPage = renderEditPage();
    expect(await screen.findByRole("link", { name: "Volver" })).toHaveAttribute("href", detailPath);
    editPage.unmount();

    renderAssignmentPage();
    expect(await screen.findByRole("link", { name: "Volver" })).toHaveAttribute("href", detailPath);
  });

  it("returns to the beneficiary detail after discarding dirty edit changes", async () => {
    const user = userEvent.setup();
    renderEditPage();

    await user.clear(await screen.findByLabelText("Teléfono"));
    await user.type(screen.getByLabelText("Teléfono"), "456");
    await user.click(screen.getByRole("link", { name: "Volver" }));
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByRole("heading", { name: "Ficha del beneficiario" })).toBeInTheDocument();
  });

  it("returns to the beneficiary detail after a successful edit save", async () => {
    const user = userEvent.setup();
    const { router } = renderEditPage();

    await user.clear(await screen.findByLabelText("Teléfono"));
    await user.type(screen.getByLabelText("Teléfono"), "456");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(mutation.mutateAsync).toHaveBeenCalledWith({
        persona: { telefono: "456" },
      }),
    );
    expect(router.state.location.pathname).toBe(detailPath);
    expect(await screen.findByRole("heading", { name: "Ficha del beneficiario" })).toBeInTheDocument();
  });
});
