import { screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { getCiclo } from "../../../api/unidadesApi";
import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { CicloDetailPage } from "./CicloDetailPage";

vi.mock("../../../api/unidadesApi", () => ({ getCiclo: vi.fn() }));

function renderDetail(path = "/app/unidades/7/ciclos/31") {
  return renderWithQueryClient(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app/unidades/:unidadId/ciclos/:cicloId" element={<CicloDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("CicloDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCiclo).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 31,
        unidad: 7,
        unidad_nombre: "Manada Amanecer",
        activo: false,
        fecha_inicio: "2026-03-01",
        fecha_termino: "2026-12-31",
        enfasis: "Aventura",
        observaciones_inicio: "Explorar el entorno.",
        observaciones_salida: "Objetivos cumplidos.",
        cerrado_at: "2026-12-31T19:15:00Z",
      },
    });
  });

  it("shows the cycle fields and both notes with their accessible detail labels", async () => {
    renderDetail();

    expect(await screen.findByRole("heading", { level: 1, name: "Aventura" })).toBeInTheDocument();
    expect(screen.getByText("Manada Amanecer")).toBeInTheDocument();
    expect(screen.getAllByText("Cerrado").length).toBeGreaterThan(0);
    expect(screen.getByRole("region", { name: "Observaciones de inicio" })).toHaveTextContent(
      "Explorar el entorno.",
    );
    expect(screen.getByRole("region", { name: "Observaciones de cierre" })).toHaveTextContent(
      "Objetivos cumplidos.",
    );
    expect(screen.getByRole("link", { name: "Volver a ciclos" })).toHaveAttribute(
      "href", "/app/unidades/7#ciclos",
    );
  });

  it("does not expose a cycle through a URL for another unit", async () => {
    renderDetail("/app/unidades/9/ciclos/31");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "no corresponde a esta unidad",
    );
    expect(screen.queryByText("Explorar el entorno.")).not.toBeInTheDocument();
  });
});
