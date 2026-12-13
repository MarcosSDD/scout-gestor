import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { useAdultoDetailQuery } from "../hooks/useAdultosQueries";
import { CertificadoFormPage } from "./CertificadoFormPage";

const mutation = vi.hoisted(() => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
}));

vi.mock("../../../../api/errors", () => ({ toApiError: (error: unknown) => error }));
vi.mock("../hooks/useAdultosQueries", () => ({ useAdultoDetailQuery: vi.fn() }));
vi.mock("../hooks/useAdultosMutations", () => ({
  useCertificadoMutation: vi.fn(() => mutation),
}));

const detail = {
  isLoading: false,
  isError: false,
  data: {
    data: { certificado_vigencia_hasta: "2027-01-01" },
    meta: { permissions: { can_renew_certificate: true } },
  },
};

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/app/personas/adultos/:adultoId/certificado",
        element: <CertificadoFormPage />,
      },
      {
        path: "/app/personas/adultos/:adultoId",
        element: <p>Ficha del adulto</p>,
      },
      { path: "/app/personas/beneficiarios", element: <p>Listado de beneficiarios</p> },
    ],
    { initialEntries: ["/app/personas/adultos/7/certificado"] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("CertificadoFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
    mutation.mutateAsync.mockResolvedValue({});
    mutation.isPending = false;
    vi.mocked(useAdultoDetailQuery).mockReturnValue(detail as never);
  });

  it("vuelve explícitamente a la ficha del adulto", async () => {
    const user = userEvent.setup();
    renderPage();

    const backLink = screen.getByRole("link", { name: "Volver" });
    expect(backLink).toHaveAttribute("href", "/app/personas/adultos/7");
    await user.click(backLink);

    expect(await screen.findByText("Ficha del adulto")).toBeInTheDocument();
  });

  it("descarta los cambios hacia la ficha del adulto", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.clear(screen.getByLabelText("Vigente hasta"));
    await user.type(screen.getByLabelText("Vigente hasta"), "2031-01-01");

    await user.click(screen.getByRole("link", { name: "Volver" }));
    await user.click(await screen.findByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByText("Ficha del adulto")).toBeInTheDocument();
  });

  it("vuelve a la ficha del adulto después de renovar el certificado", async () => {
    const user = userEvent.setup();
    renderPage();
    const certificate = new File(["%PDF-1.4"], "certificado.pdf", {
      type: "application/pdf",
    });
    await user.upload(screen.getByLabelText("Certificado PDF"), certificate);
    await user.click(screen.getByRole("button", { name: "Renovar certificado" }));

    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      certificado_vigencia_hasta: "2027-01-01",
      certificado_inhabilidades: certificate,
    });
    expect(await screen.findByText("Ficha del adulto")).toBeInTheDocument();
  });
});
