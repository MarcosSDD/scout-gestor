import { screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import type { ApoderadoDetail } from "../../../../api/personasApi";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { useApoderadoDetailQuery, useApoderadoEdicionQuery } from "../hooks/useApoderadosQueries";
import { ApoderadoDetailPage } from "./ApoderadoDetailPage";

vi.mock("../hooks/useApoderadosQueries", () => ({
  useApoderadoDetailQuery: vi.fn(),
  useApoderadoEdicionQuery: vi.fn(),
}));
vi.mock("../../common/hooks/useAuthorizedPersonaPhoto", () => ({
  useAuthorizedPersonaPhoto: () => null,
}));

const detail: ApoderadoDetail = {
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
        path: "/app/personas/apoderados/:apoderadoId",
        element: <ApoderadoDetailPage />,
      },
    ],
    { initialEntries: ["/app/personas/apoderados/9"] },
  );
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("ApoderadoDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApoderadoDetailQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: detail,
        meta: { permissions: { can_edit: false } },
      },
      isLoading: false,
      error: null,
    } as never);
  });

  it.each(["responsable de grupo", "responsable de unidad", "asistente de unidad"])(
    "shows the edit action when the composed endpoint allows a %s",
    async () => {
      vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
        data: {
          success: true,
          message: "OK",
          data: { persona: {}, relaciones: [] },
          meta: { permissions: { can_edit: true, can_edit_relationships: true } },
        },
        isLoading: false,
        isError: false,
      } as never);

      renderPage();

      expect(await screen.findByRole("link", { name: "Editar apoderado" })).toHaveAttribute(
        "href",
        "/app/personas/apoderados/9/editar",
      );
    },
  );

  it("does not show the edit action when the composed endpoint denies it", () => {
    vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: { persona: {}, relaciones: [] },
        meta: { permissions: { can_edit: false } },
      },
      isLoading: false,
      isError: false,
    } as never);

    renderPage();

    expect(screen.queryByRole("link", { name: "Editar apoderado" })).not.toBeInTheDocument();
  });

  it("uses the apoderado image as the default cover", () => {
    vi.mocked(useApoderadoEdicionQuery).mockReturnValue({
      data: {
        success: true,
        message: "OK",
        data: { persona: {}, relaciones: [] },
        meta: { permissions: { can_edit: false } },
      },
      isLoading: false,
      isError: false,
    } as never);

    renderPage();

    expect(document.querySelector('img[src="/images/apoderado.jpg"]')).toHaveAttribute(
      "alt",
      "",
    );
  });
});
