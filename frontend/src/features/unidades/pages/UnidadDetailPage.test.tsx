import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import {
  getAdultoUnidadRol,
  getAdultoUnidadRoles,
  getCiclos,
  getSubgrupo,
  getSubgrupoMiembro,
  getSubgrupoMiembros,
  getSubgrupos,
  getUnidad,
  deactivateUnidad,
  reactivateUnidad,
} from "../../../api/unidadesApi";
import { getBeneficiarios } from "../../../api/personasApi";
import { renderWithQueryClient } from "../../../test/renderWithQueryClient";
import { UnidadDetailPage } from "./UnidadDetailPage";

vi.mock("../../../api/unidadesApi", () => ({
  getUnidad: vi.fn(), getSubgrupos: vi.fn(), getAdultoUnidadRoles: vi.fn(), getCiclos: vi.fn(),
  getSubgrupo: vi.fn(), getSubgrupoMiembros: vi.fn(), getSubgrupoMiembro: vi.fn(),
  getAdultoUnidadRol: vi.fn(), deactivateUnidad: vi.fn(), reactivateUnidad: vi.fn(),
}));
vi.mock("../../../api/personasApi", () => ({ getBeneficiarios: vi.fn() }));

const emptyMeta = { count: 0, next: null, previous: null };

function renderUnit(hash: string) {
  return renderWithQueryClient(<MemoryRouter initialEntries={[`/app/unidades/7#${hash}`]}><Routes>
    <Route path="/app/unidades/:unidadId" element={<UnidadDetailPage />} />
  </Routes></MemoryRouter>);
}

describe("UnidadDetailPage", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close() {
      this.open = false;
    };
  });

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
    vi.mocked(getSubgrupos).mockResolvedValue({ success: true, message: "OK", data: [], meta: emptyMeta });
    vi.mocked(getAdultoUnidadRoles).mockResolvedValue({ success: true, message: "OK", data: [], meta: emptyMeta });
    vi.mocked(getSubgrupo).mockResolvedValue({
      success: true, message: "OK",
      data: { id: 12, nombre: "Patrulla Águila", unidad: 7, unidad_nombre: "Manada Amanecer", lider_juvenil: 5 },
      meta: { permissions: { can_edit: true, can_assign_leader: true } },
    });
    vi.mocked(getSubgrupoMiembros).mockResolvedValue({ success: true, message: "OK", data: [], meta: emptyMeta });
    vi.mocked(getSubgrupoMiembro).mockResolvedValue({
      success: true, message: "OK",
      data: { id: 40, subgrupo: 12, subgrupo_nombre: "Patrulla Águila", beneficiario: 5, beneficiario_persona_nombre: "Ana Soto" },
      meta: { permissions: { can_reassign: true } },
    });
    vi.mocked(getBeneficiarios).mockResolvedValue({ success: true, message: "OK", data: [], meta: emptyMeta });
    vi.mocked(getAdultoUnidadRol).mockResolvedValue({
      success: true, message: "OK",
      data: { id: 21, unidad: 7, unidad_nombre: "Manada Amanecer", adulto: 3, adulto_persona_nombre: "Camila Rojas", rol: "RESPONSABLE" },
      meta: { permissions: { can_edit_role: true } },
    });
  });

  it("renders readable information values with a status pill", async () => {
    renderUnit("informacion");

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

    renderUnit("informacion");

    expect(await screen.findByText("Sin límite")).toBeInTheDocument();
    expect(screen.getByText("Solo mujeres")).toBeInTheDocument();
    expect(screen.getByText("Inactiva")).toBeInTheDocument();
  });

  it("uses the unit summary, branch appearance, scoped actions and section routes", async () => {
    renderUnit("subgrupos");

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

  it("confirms a reason before requesting the unit deactivation", async () => {
    const user = userEvent.setup();
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 0, subgrupos: 0, adultos_asignados: 0 },
        permissions: { can_edit: true },
      },
    });
    vi.mocked(deactivateUnidad).mockResolvedValue({ success: true, message: "OK", data: {} as never });
    renderUnit("informacion");

    await user.click(await screen.findByRole("button", { name: "Desactivar unidad" }));
    await user.click(screen.getAllByRole("button", { name: "Desactivar unidad" })[1]);
    expect(await screen.findByText("Indica el motivo de la desactivación.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Motivo de la desactivación"), "Cierre administrativo");
    await user.click(screen.getAllByRole("button", { name: "Desactivar unidad" })[1]);
    expect(deactivateUnidad).toHaveBeenCalledWith(7, "Cierre administrativo");
  });

  it("blocks the confirmation UI when the summary reports linked people", async () => {
    const user = userEvent.setup();
    renderUnit("informacion");

    await user.click(await screen.findByRole("button", { name: "Desactivar unidad" }));

    expect(await screen.findByText(/porque tiene beneficiarios o adultos asociados/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Motivo de la desactivación")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entendido" })).toBeInTheDocument();
  });

  it("reactivates an inactive unit only after a reason is entered", async () => {
    const user = userEvent.setup();
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "INACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 0, subgrupos: 0, adultos_asignados: 0 },
        permissions: { can_reactivate: true },
      },
    });
    vi.mocked(reactivateUnidad).mockResolvedValue({ success: true, message: "OK", data: {} as never });
    renderUnit("informacion");

    await user.click(await screen.findByRole("button", { name: "Reactivar unidad" }));
    await user.click(screen.getAllByRole("button", { name: "Reactivar unidad" })[1]);
    expect(await screen.findByText("Indica el motivo de la reactivación.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Motivo de la reactivación"), "Se regularizó la operación");
    await user.click(screen.getAllByRole("button", { name: "Reactivar unidad" })[1]);
    expect(reactivateUnidad).toHaveBeenCalledWith(7, "Se regularizó la operación");
  });

  it("shows the new subgroup action when the backend grants creation", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 3, adultos_asignados: 2 },
        permissions: { can_edit: false, can_create_subgroup: true, can_manage_memberships: true, can_manage_adult_assignments: false },
      },
    });

    renderUnit("informacion");

    expect(await screen.findByRole("link", { name: "Nuevo subgrupo" })).toHaveAttribute(
      "href", "/app/unidades/7/subgrupos/nuevo",
    );
  });

  it("renders subgroup cards with readable actions and member rows", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 3, adultos_asignados: 2 },
        permissions: { can_edit: true, can_create_subgroup: false, can_manage_memberships: true, can_manage_adult_assignments: true },
      },
    });
    vi.mocked(getSubgrupos).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 12, nombre: "Patrulla Águila", unidad: 7, unidad_nombre: "Manada Amanecer", lider_juvenil: 5 }],
      meta: { count: 1, next: null, previous: null },
    });
    vi.mocked(getSubgrupoMiembros).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 40, subgrupo: 12, subgrupo_nombre: "Patrulla Águila", beneficiario: 5, beneficiario_persona_nombre: "Ana Soto" }],
      meta: { count: 1, next: null, previous: null },
    });

    renderUnit("subgrupos");

    expect(await screen.findByRole("heading", { level: 3, name: "Patrulla Águila" })).toBeInTheDocument();
    expect(await screen.findByText("1 integrante")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar subgrupo" })).toHaveAttribute("href", "/app/unidades/subgrupos/12/editar");
    expect(screen.getByRole("link", { name: "Agregar integrante" })).toHaveAttribute("href", "/app/unidades/7/subgrupos/12/miembros/nuevo");
    expect(await screen.findByRole("link", { name: "Ana Soto" })).toHaveAttribute(
      "href", "/app/personas/beneficiarios/5",
    );
    expect(screen.getByText("Líder")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Reasignar" })).toHaveAttribute("href", "/app/unidades/miembros/40/reasignar");
  });

  it("shows active beneficiaries without a subgroup in a warning section", async () => {
    vi.mocked(getBeneficiarios).mockResolvedValue({
      success: true,
      message: "OK",
      data: [{ id: 9, persona: 19, persona_nombre: "Ben Sin Subgrupo", activo: true }],
      meta: { count: 1, next: null, previous: null },
    } as never);

    renderUnit("subgrupos");

    expect(await screen.findByRole("heading", { level: 3, name: "Sin Subgrupo" })).toBeInTheDocument();
    expect(screen.getByText("Estos beneficiarios activos aún no tienen un subgrupo asignado.")).toBeInTheDocument();
    expect(screen.getByText("Ben Sin Subgrupo")).toBeInTheDocument();
    expect(getBeneficiarios).toHaveBeenCalledWith({
      unidad_id: 7,
      estado: "ACTIVO",
      sin_subgrupo: true,
      page: 1,
    });
  });

  it("keeps membership actions without exposing subgroup editing when the backend denies it", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 1, adultos_asignados: 2 },
        permissions: { can_edit: false, can_create_subgroup: false, can_manage_memberships: true, can_manage_adult_assignments: false },
      },
    });
    vi.mocked(getSubgrupos).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 12, nombre: "Patrulla Águila", unidad: 7, unidad_nombre: "Manada Amanecer", lider_juvenil: null }],
      meta: { count: 1, next: null, previous: null },
    });
    vi.mocked(getSubgrupo).mockResolvedValue({
      success: true, message: "OK",
      data: { id: 12, nombre: "Patrulla Águila", unidad: 7, unidad_nombre: "Manada Amanecer", lider_juvenil: null },
      meta: { permissions: { can_edit: false, can_manage_memberships: true, can_assign_leader: false } },
    });

    renderUnit("subgrupos");

    expect(await screen.findByRole("link", { name: "Agregar integrante" })).toHaveAttribute(
      "href", "/app/unidades/7/subgrupos/12/miembros/nuevo",
    );
    expect(screen.queryByRole("link", { name: "Editar subgrupo" })).not.toBeInTheDocument();
  });

  it("does not link beneficiaries when the opened unit has no membership capability", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 1, adultos_asignados: 2 },
        permissions: { can_edit: false, can_create_subgroup: false, can_manage_memberships: false, can_manage_adult_assignments: false },
      },
    });
    vi.mocked(getSubgrupos).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 12, nombre: "Patrulla Águila", unidad: 7, unidad_nombre: "Manada Amanecer", lider_juvenil: null }],
      meta: { count: 1, next: null, previous: null },
    });
    vi.mocked(getSubgrupoMiembros).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 40, subgrupo: 12, subgrupo_nombre: "Patrulla Águila", beneficiario: 5, beneficiario_persona_nombre: "Ana Soto" }],
      meta: { count: 1, next: null, previous: null },
    });

    renderUnit("subgrupos");

    expect(await screen.findByText("Ana Soto")).not.toHaveAttribute("href");
    expect(screen.queryByRole("link", { name: "Ana Soto" })).not.toBeInTheDocument();
  });

  it("renders the adult team role as a readable pill", async () => {
    vi.mocked(getAdultoUnidadRoles).mockResolvedValue({
      success: true, message: "OK",
      data: [{ id: 21, unidad: 7, unidad_nombre: "Manada Amanecer", adulto: 3, adulto_persona_nombre: "Camila Rojas", rol: "RESPONSABLE" }],
      meta: { count: 1, next: null, previous: null },
    });

    renderUnit("equipo-adulto");

    expect(await screen.findByRole("heading", { level: 3, name: "Camila Rojas" })).toBeInTheDocument();
    expect(screen.getByText("Responsable de unidad")).toBeInTheDocument();
    expect(screen.queryByText(/^RESPONSABLE$/)).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Editar rol" })).toHaveAttribute("href", "/app/unidades/adultos/21/editar");
  });

  it("links each cycle to its detail view", async () => {
    vi.mocked(getUnidad).mockResolvedValue({
      success: true, message: "OK", data: {
        id: 7, grupo: 1, grupo_nombre: "Grupo Mapu", rama: 2, rama_nombre: "Lobatos",
        nombre: "Manada Amanecer", tipo_composicion: "MIXTA", estado: "ACTIVA", cupo_maximo: 30,
      }, meta: {
        summary: { beneficiarios_activos: 18, subgrupos: 3, adultos_asignados: 2 },
        permissions: { can_manage_ciclos: true },
      },
    });
    vi.mocked(getCiclos).mockImplementation(async ({ activo }) => ({
      success: true,
      message: "OK",
      data: activo
        ? [{
            id: 31, unidad: 7, unidad_nombre: "Manada Amanecer", activo: true,
            fecha_inicio: "2026-03-01", fecha_termino: "2026-12-31", enfasis: "Aventura",
            observaciones_inicio: "", observaciones_salida: "", cerrado_at: null,
          }]
        : [],
      meta: emptyMeta,
    }));

    renderUnit("ciclos");

    expect(await screen.findByRole("heading", { level: 3, name: "Aventura" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver detalles del ciclo" })).toHaveAttribute(
      "href", "/app/unidades/7/ciclos/31",
    );
  });

  it("recovers from a subgroups error when retrying", async () => {
    vi.mocked(getSubgrupos).mockRejectedValueOnce(new Error("network"));

    renderUnit("subgrupos");

    expect(await screen.findByRole("alert")).toHaveTextContent("No fue posible cargar los subgrupos.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("No hay subgrupos registrados.")).toBeInTheDocument();
  });
});
