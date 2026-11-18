import { fireEvent, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { getAdultoUnidadRoles, getSubgrupos, getUnidad } from "../../api/unidadesApi";
import { renderWithQueryClient } from "../../test/renderWithQueryClient";
import { UnidadDetailPage } from "./UnidadDetailPage";

vi.mock("../../api/unidadesApi", () => ({
  getUnidad: vi.fn(), getSubgrupos: vi.fn(), getAdultoUnidadRoles: vi.fn(),
  getSubgrupo: vi.fn(), getSubgrupoMiembros: vi.fn(), getAdultoUnidadRol: vi.fn(),
}));

describe("UnidadDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 3, adultos_asignados: 2 },
        permissions: { can_edit: true, can_create_subgroup: false, can_manage_memberships: false, can_manage_adult_assignments: true },
      },
    });
    vi.mocked(getSubgrupos).mockResolvedValue({ success: true, message: "OK", data: [], meta: { count: 0, next: null, previous: null } });
    vi.mocked(getAdultoUnidadRoles).mockResolvedValue({ success: true, message: "OK", data: [], meta: { count: 0, next: null, previous: null } });
  });

  it("renders readable information values with a status pill", async () => {
    renderWithQueryClient(<MemoryRouter initialEntries={["/app/unidades/7#informacion"]}><Routes>
      <Route path="/app/unidades/:unidadId" element={<UnidadDetailPage />} />
    </Routes></MemoryRouter>);

    expect(await screen.findByRole("heading", { name: "Información de la unidad" })).toBeInTheDocument();
    expect(screen.getByText("Grupo Mapu")).toBeInTheDocument();
    expect(screen.getByText("Lobatos")).toBeInTheDocument();
    expect(screen.getByText("Mixta")).toBeInTheDocument();
    expect(screen.getByText("Activa")).toBeInTheDocument();
    expect(screen.getByText("30 personas")).toBeInTheDocument();
    expect(screen.queryByText(/_/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^(MIXTA|ACTIVA)$/)).not.toBeInTheDocument();
  });

  it("shows an unlimited capacity when the unit has no maximum", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "SOLO_MUJERES", estado: "INACTIVA", cupo_maximo: null,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 3, adultos_asignados: 2 },
        permissions: { can_edit: true, can_create_subgroup: false, can_manage_memberships: false, can_manage_adult_assignments: true },
      },
    });

    renderWithQueryClient(<MemoryRouter initialEntries={["/app/unidades/7#informacion"]}><Routes>
      <Route path="/app/unidades/:unidadId" element={<UnidadDetailPage />} />
    </Routes></MemoryRouter>);

    expect(await screen.findByText("Sin límite")).toBeInTheDocument();
    expect(screen.getByText("Solo mujeres")).toBeInTheDocument();
    expect(screen.getByText("Inactiva")).toBeInTheDocument();
  });

  it("uses the unit summary, branch appearance, scoped actions and section routes", async () => {
    renderWithQueryClient(<MemoryRouter initialEntries={["/app/unidades/7#subgrupos"]}><Routes>
      <Route path="/app/unidades/:unidadId" element={<UnidadDetailPage />} />
    </Routes></MemoryRouter>);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Manada Amanecer");
    expect(screen.getByText("Rama Lobatos")).toBeInTheDocument();
    expect(screen.getByText("Beneficiarios activos", { selector: "dt" }).nextElementSibling).toHaveTextContent("18");
    expect(screen.getByRole("link", { name: "Editar unidad" })).toHaveAttribute("href", "/app/unidades/7/editar");
    expect(screen.getByRole("link", { name: "Asignar adulto" })).toHaveAttribute("href", "/app/unidades/7/adultos/nuevo");
    expect(screen.queryByRole("link", { name: "Nuevo subgrupo" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Subgrupos" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: "Equipo adulto" })).toHaveAttribute("href", "#equipo-adulto");
    expect(await screen.findByText("No hay subgrupos registrados.")).toBeInTheDocument();
    expect(screen.queryByText("No hay adultos asignados.")).not.toBeInTheDocument();
    expect(getAdultoUnidadRoles).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Equipo adulto" }));
    expect(await screen.findByText("No hay adultos asignados.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Equipo adulto" })).toHaveAttribute("aria-current", "location");
    expect(document.getElementById("equipo-adulto")).toHaveFocus();
  });
});
