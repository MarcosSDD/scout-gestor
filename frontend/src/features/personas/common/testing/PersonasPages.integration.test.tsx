import { fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";

import {
  downloadPrivatePersonaCover,
  downloadPrivatePhoto,
} from "../../../../api/privateFileApi";
import {
  getAdulto,
  getApoderado,
  getApoderadoBeneficiarios,
  getApoderadosBeneficiario,
  getBeneficiario,
  getBeneficiariosAltaApoderado,
  getProgresiones,
  getPersonas,
} from "../../../../api/personasApi";
import { getRamas } from "../../../../api/catalogosApi";
import { listFichasMedicas } from "../../../../api/saludApi";
import { renderWithQueryClient as renderQuery } from "../../../../test/renderWithQueryClient";
import { AuthContext } from "../../../auth/session/AuthContext";
import { AdultoDetailPage } from "../../adultos/pages/AdultoDetailPage";
import { ApoderadoDetailPage } from "../../apoderados/pages/ApoderadoDetailPage";
import { BeneficiarioDetailPage } from "../../beneficiarios/pages/BeneficiarioDetailPage";
import { OwnPersonaPage } from "../../pages/OwnPersonaPage";
import { PersonaDetailPage } from "../../pages/PersonaDetailPage";
import { AdultosPage } from "../../adultos/pages/AdultosPage";
import { ApoderadosPage } from "../../apoderados/pages/ApoderadosPage";
import { BeneficiariosPage } from "../../beneficiarios/pages/BeneficiariosPage";
import { PersonasListPage as PersonasPage } from "../../pages/PersonasListPage";
import { cardAuth } from "./cardTestAuth";
import {
  useAdultoRolQuery,
  useAdultoRolesQuery,
} from "../../../unidades/hooks/useStructuralQueries";

function renderWithQueryClient(children: ReactNode) {
  return renderQuery(<AuthContext value={cardAuth}>{children}</AuthContext>);
}

vi.mock("../../../../api/personasApi", () => ({
  getPersonas: vi.fn(),
  getAdultos: vi.fn(),
  getBeneficiarios: vi.fn(),
  getApoderados: vi.fn(),
  getBeneficiariosAltaApoderado: vi.fn(),
  getAdulto: vi.fn(),
  getBeneficiario: vi.fn(),
  getApoderado: vi.fn(),
  getApoderadosBeneficiario: vi.fn(),
  getApoderadoBeneficiarios: vi.fn(),
  getProgresiones: vi.fn(),
  getPersona: vi.fn(),
}));
vi.mock("../../../../api/catalogosApi", () => ({ getRamas: vi.fn() }));
vi.mock("../../../../api/saludApi", () => ({ listFichasMedicas: vi.fn() }));
vi.mock("../../../unidades/hooks/useStructuralQueries", () => ({
  useUnidadOptionsQuery: vi.fn(),
  useAdultoRolesQuery: vi.fn(() => ({
    data: { data: [] },
    isLoading: false,
    isError: false,
  })),
  useAdultoRolQuery: vi.fn(() => ({
    data: undefined,
    isLoading: false,
    isError: false,
  })),
}));
vi.mock("../../../../api/privateFileApi", () => ({
  downloadPrivatePersonaCover: vi.fn(),
  downloadPrivatePhoto: vi.fn(),
  revokePrivateFile: vi.fn(),
}));

const permissions = {
  can_edit: true,
  can_download_photo: true,
  can_download_certificate: true,
  can_manage_progression: true,
  can_edit_committee: true,
};
const persona = {
  id: 42,
  nombres: "Ana María",
  apellidos: "Rojas Soto",
  estado: "ACTIVO",
  rut: "11.111.111-1",
  fecha_nacimiento: "1990-02-03",
  sexo: "F",
  direccion: "Calle Scout 10",
  telefono: "+56912345678",
  email: "ana@example.test",
  foto_disponible: true,
};

function detailRoute(route: string, initialEntry: string, page: ReactNode) {
  return (
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={route} element={page} />
      </Routes>
    </MemoryRouter>
  );
}

describe("PersonasPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAdultoRolesQuery).mockReturnValue({
      data: { data: [] },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useAdultoRolQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(getBeneficiariosAltaApoderado).mockResolvedValue({
      success: true,
      message: "OK",
      data: [{ id: 1, nombre_completo: "Beneficiario autorizado" }],
      meta: { count: 1, next: null, previous: null },
    });
    vi.mocked(getApoderadosBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getApoderadoBeneficiarios).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
  });

  it("renders guardian committee roles, defaults and profile navigation with opt-in metadata", async () => {
    const { getApoderados } = await import("../../../../api/personasApi");
    vi.mocked(getApoderados).mockResolvedValue({
      success: true,
      message: "OK",
      meta: {
        count: 3,
        next: "/next",
        previous: null,
        permissions: { can_create: true },
      },
      data: [
        {
          id: 7,
          persona: 42,
          persona_nombre: "Ana Comité",
          persona_estado: "ACTIVO",
          es_miembro_comite: true,
          rol_comite: "Tesorera",
        },
        {
          id: 8,
          persona: 43,
          persona_nombre: "Luis Tutor",
          persona_estado: "ACTIVO",
          es_miembro_comite: true,
          rol_comite: " ",
        },
        {
          id: 9,
          persona: 44,
          persona_nombre: "Eva Tutora",
          persona_estado: "ACTIVO",
          es_miembro_comite: false,
          rol_comite: "Secretaria",
        },
      ],
    });
    renderWithQueryClient(
      <MemoryRouter>
        <ApoderadosPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { level: 4, name: "Ana Comité" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Tesorera")).toBeInTheDocument();
    expect(screen.getAllByText("Apoderado")).toHaveLength(2);
    expect(screen.queryByText("Secretaria")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver ficha de Ana Comité" }),
    ).toHaveAttribute("href", "/app/personas/apoderados/7");
    expect(getApoderados).toHaveBeenLastCalledWith({ include_card_meta: true });
    expect(
      await screen.findByRole("link", { name: "Nuevo apoderado" }),
    ).toHaveAttribute("href", "/app/personas/apoderados/nuevo");
    expect(downloadPrivatePhoto).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(getApoderados).toHaveBeenLastCalledWith({
      page: 2,
      include_card_meta: true,
    });
  });

  it("renders minimal PII and persists filters through the URL query", async () => {
    vi.mocked(getPersonas).mockResolvedValue({
      success: true,
      message: "OK",
      meta: { count: 1, next: null, previous: null },
      data: [{ id: 1, nombre_completo: "Ana Rojas", estado: "ACTIVO" }],
    });
    renderWithQueryClient(
      <MemoryRouter>
        <PersonasPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Ana Rojas")).toBeInTheDocument();
    expect(screen.queryByText("11.111.111-1")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar"), {
      target: { value: "Ana" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(getPersonas).toHaveBeenLastCalledWith({ search: "Ana" });
  });

  it("shows the unified adult alta entry only when the list grants can_create", async () => {
    const { getAdultos } = await import("../../../../api/personasApi");
    vi.mocked(getAdultos).mockResolvedValue({
      success: true,
      message: "OK",
      meta: {
        count: 1,
        next: null,
        previous: null,
        permissions: { can_create: true },
        cards: {},
      },
      data: [
        {
          id: 1,
          persona: 101,
          persona_nombre: "María Scout",
          persona_estado: "ACTIVO",
          rol_principal: "GUIADORA",
          certificado_vigencia_hasta: "2030-01-01",
          certificado_vigente: true,
        },
      ],
    });
    renderWithQueryClient(
      <MemoryRouter>
        <AdultosPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("link", { name: "Nueva guiadora / dirigente" }),
    ).toHaveAttribute("href", "/app/personas/adultos/nuevo");
  });

  it("hides adult alta entries when the list does not grant can_create", async () => {
    const { getAdultos } = await import("../../../../api/personasApi");
    vi.mocked(getAdultos).mockResolvedValue({
      success: true,
      message: "OK",
      meta: {
        count: 1,
        next: null,
        previous: null,
        permissions: { can_create: false },
        cards: {},
      },
      data: [
        {
          id: 1,
          persona: 101,
          persona_nombre: "María Scout",
          persona_estado: "ACTIVO",
          rol_principal: "GUIADORA",
          certificado_vigencia_hasta: "2030-01-01",
          certificado_vigente: true,
        },
      ],
    });
    renderWithQueryClient(
      <MemoryRouter>
        <AdultosPage />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 4, name: "María Scout" });
    expect(
      screen.queryByRole("link", { name: "Nueva guiadora / dirigente" }),
    ).not.toBeInTheDocument();
  });

  it("uses the role display label and sends GUIADORA when filtering guiadoras", async () => {
    const { getAdultos } = await import("../../../../api/personasApi");
    vi.mocked(getAdultos).mockResolvedValue({
      success: true,
      message: "OK",
      meta: { count: 2, next: null, previous: null },
      data: [
        {
          id: 1,
          persona: 101,
          persona_nombre: "María Scout",
          persona_estado: "ACTIVO",
          rol_principal: "GUIADORA",
          rol_principal_display: "Guiadora de unidad",
          certificado_vigencia_hasta: "2030-01-01",
          certificado_vigente: true,
        },
        {
          id: 2,
          persona: 2,
          persona_nombre: "Elena Legacy",
          persona_estado: "ACTIVO",
          rol_principal: "GUIA",
          certificado_vigencia_hasta: "2030-01-01",
          certificado_vigente: true,
        },
      ],
    });
    renderWithQueryClient(
      <MemoryRouter>
        <AdultosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Guiadora de unidad")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "María Scout" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver ficha de María Scout" }),
    ).toHaveAttribute("href", "/app/personas/adultos/1");
    expect(getAdultos).toHaveBeenCalledWith({ include_card_meta: true });
    expect(screen.getAllByText("Guiadora")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Rol"), {
      target: { value: "GUIADORA" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(getAdultos).toHaveBeenLastCalledWith({
      rol_principal: "GUIADORA",
      include_card_meta: true,
    });
  });

  it("filters beneficiaries by branch and unit names, preserving initial URL filters until applied", async () => {
    const { useUnidadOptionsQuery } = await import(
      "../../../unidades/hooks/useStructuralQueries"
    );
    const { getBeneficiarios } = await import("../../../../api/personasApi");
    vi.mocked(getRamas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [
        {
          id: 2,
          nombre: "Tropa",
          edad_minima: 11,
          edad_maxima: 15,
          activa: true,
        },
      ],
    });
    vi.mocked(useUnidadOptionsQuery).mockReturnValue({
      data: {
        data: [
          {
            id: 8,
            nombre: "Pumas",
            grupo_nombre: "Grupo Norte",
            estado: "INACTIVA",
          },
        ],
      },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(getBeneficiarios).mockResolvedValue({
      success: true,
      message: "OK",
      data: [
        {
          id: 8,
          persona: 42,
          persona_nombre: "Ana Beneficiaria",
          persona_estado: "ACTIVO",
          rama_actual: 2,
          rama_nombre: "Tropa",
          unidad: 8,
          unidad_nombre: "Pumas",
          grupo: 1,
          grupo_nombre: "Norte",
          fecha_ingreso: "2020-01-01",
        },
      ],
      meta: {
        count: 1,
        next: null,
        previous: null,
        cards: { "8": { foto_disponible: true, can_download_photo: true } },
      },
    });
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({
      url: "blob:card",
      filename: undefined,
    });
    renderWithQueryClient(
      <MemoryRouter
        initialEntries={["/app/personas/beneficiarios/?rama_id=2&unidad_id=8"]}
      >
        <BeneficiariosPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("option", { name: "Tropa" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Rama")).toHaveValue("2");
    expect(
      screen.getByRole("heading", { level: 4, name: "Ana Beneficiaria" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver ficha de Ana Beneficiaria" }),
    ).toHaveAttribute("href", "/app/personas/beneficiarios/8");
    expect(screen.getByText("Beneficiario")).toBeInTheDocument();
    await waitFor(() => expect(downloadPrivatePhoto).toHaveBeenCalledWith(42));
    expect(screen.getByLabelText("Unidad")).toHaveValue("8");
    expect(
      screen.getByRole("option", { name: "Pumas · Grupo Norte · Inactiva" }),
    ).toBeInTheDocument();
    expect(getBeneficiarios).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rama_id: 2,
        unidad_id: 8,
        include_card_meta: true,
      }),
    );

    fireEvent.change(screen.getByLabelText("Rama"), { target: { value: "" } });
    expect(screen.getByLabelText("Unidad")).toHaveValue("");
    expect(screen.getByLabelText("Unidad")).toBeDisabled();
    expect(getBeneficiarios).toHaveBeenLastCalledWith(
      expect.objectContaining({ rama_id: 2, unidad_id: 8 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(getBeneficiarios).toHaveBeenLastCalledWith(
        expect.not.objectContaining({
          rama_id: expect.anything(),
          unidad_id: expect.anything(),
        }),
      ),
    );
  });

  it("shows loading, unavailable, and empty unit option labels", async () => {
    const { useUnidadOptionsQuery } = await import(
      "../../../unidades/hooks/useStructuralQueries"
    );
    const { getBeneficiarios } = await import("../../../../api/personasApi");
    vi.mocked(getRamas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [
        {
          id: 2,
          nombre: "Tropa",
          edad_minima: 11,
          edad_maxima: 15,
          activa: true,
        },
      ],
    });
    vi.mocked(getBeneficiarios).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(useUnidadOptionsQuery).mockReturnValue({
      isLoading: true,
      isError: false,
    } as never);
    const view = renderWithQueryClient(
      <MemoryRouter initialEntries={["/app/personas/beneficiarios/?rama_id=2"]}>
        <BeneficiariosPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("option", { name: "Cargando unidad…" }),
    ).toBeInTheDocument();
    view.unmount();

    vi.mocked(useUnidadOptionsQuery).mockReturnValue({
      isLoading: false,
      isError: true,
    } as never);
    const errorView = renderWithQueryClient(
      <MemoryRouter initialEntries={["/app/personas/beneficiarios/?rama_id=2"]}>
        <BeneficiariosPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("option", {
        name: "No fue posible cargar unidades.",
      }),
    ).toBeInTheDocument();
    errorView.unmount();

    vi.mocked(useUnidadOptionsQuery).mockReturnValue({
      data: { data: [] },
      isLoading: false,
      isError: false,
    } as never);
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/app/personas/beneficiarios/?rama_id=2"]}>
        <BeneficiariosPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("option", {
        name: "No hay unidades disponibles.",
      }),
    ).toBeInTheDocument();
  });

  it("renders an adult detail from the nested persona contract and downloads its photo by persona ID", async () => {
    vi.mocked(getAdulto).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 7,
        persona,
        rol_principal: "GUIA",
        certificado_vigencia_hasta: "2030-01-01",
        certificado_vigente: true,
        certificado_disponible: true,
      },
      meta: {
        permissions: {
          ...permissions,
          can_edit_persona: true,
          can_manage_adult_assignments: true,
          can_renew_certificate: true,
        },
        roles_editables: ["DIRIGENTE", "GUIADORA", "COLABORADOR"],
      },
    });
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({
      url: "blob:adulto",
      filename: "adulto.jpg",
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/adultos/:adultoId",
        "/app/personas/adultos/7",
        <AdultoDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ana María Rojas Soto" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute(
      "href",
      "/app/personas/adultos/7/editar",
    );
    expect(
      screen.getByRole("link", { name: "Renovar certificado" }),
    ).toHaveAttribute("href", "/app/personas/adultos/7/certificado");
    expect(
      screen.queryByRole("link", { name: "Editar adulto" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Asignar a unidad" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Descargar certificado" }),
    ).not.toBeInTheDocument();
    expect(useAdultoRolesQuery).not.toHaveBeenCalled();
    expect(screen.getByText("11.111.111-1")).toBeInTheDocument();
    expect(screen.getByText("ana@example.test")).toBeInTheDocument();
    expect(
      await screen.findByAltText("Foto de Ana María Rojas Soto"),
    ).toHaveAttribute("src", "blob:adulto");
    expect(downloadPrivatePhoto).toHaveBeenCalledWith(42);
    expect(
      screen.queryByRole("heading", { name: "Asignaciones de unidad" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Asignaciones" }));
    expect(
      await screen.findByRole("heading", { name: "Asignaciones de unidad" }),
    ).toBeInTheDocument();
  });

  it("shows a pending certificate and offers upload instead of an unavailable download", async () => {
    vi.mocked(getAdulto).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 7,
        persona,
        rol_principal: "GUIADORA",
        certificado_vigencia_hasta: null,
        certificado_vigente: false,
        certificado_disponible: false,
      },
      meta: {
        permissions: {
          can_renew_certificate: true,
          can_download_certificate: true,
        },
      },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/adultos/:adultoId",
        "/app/personas/adultos/7",
        <AdultoDetailPage />,
      ),
    );

    expect(await screen.findByText("Pendiente")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cargar certificado" }),
    ).toHaveAttribute("href", "/app/personas/adultos/7/certificado");
    expect(
      screen.queryByRole("button", { name: "Descargar certificado" }),
    ).not.toBeInTheDocument();
  });

  it("lists assignments from the adulto-scoped endpoint and links authorized cargos", async () => {
    vi.mocked(getAdulto).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 7, persona, rol_principal: "GUIA" },
      meta: {
        permissions: { can_edit: false, can_download_certificate: false },
      },
    });
    vi.mocked(useAdultoRolesQuery).mockReturnValue({
      data: {
        data: [
          {
            id: 31,
            unidad: 5,
            unidad_nombre: "Tropa Puma",
            adulto: 7,
            adulto_persona_nombre: "Ana María Rojas Soto",
            rol: "ASISTENTE",
          },
        ],
      },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useAdultoRolQuery).mockReturnValue({
      data: {
        data: { id: 31 },
        meta: { permissions: { can_edit_role: true } },
      },
      isLoading: false,
      isError: false,
    } as never);
    renderWithQueryClient(
      detailRoute(
        "/app/personas/adultos/:adultoId",
        "/app/personas/adultos/7",
        <AdultoDetailPage />,
      ),
    );

    await screen.findByRole("heading", { name: "Ana María Rojas Soto" });
    expect(useAdultoRolesQuery).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Asignaciones" }));
    expect(await screen.findByText("Tropa Puma")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Tropa Puma" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Cargo")).toBeInTheDocument();
    expect(screen.getByText("ASISTENTE")).toBeInTheDocument();
    expect(useAdultoRolesQuery).toHaveBeenCalledWith({ adulto_id: 7 });
    expect(screen.getByRole("link", { name: "Editar cargo" })).toHaveAttribute(
      "href",
      "/app/unidades/adultos/31/editar",
    );
  });

  it("fails closed for adult actions and certificates without capabilities", async () => {
    vi.mocked(getAdulto).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 7, persona, rol_principal: "GUIA" },
      meta: {
        permissions: {
          can_edit: false,
          can_edit_persona: false,
          can_manage_adult_assignments: false,
          can_download_certificate: false,
          can_renew_certificate: false,
          can_download_photo: false,
        },
      },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/adultos/:adultoId",
        "/app/personas/adultos/7",
        <AdultoDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ana María Rojas Soto" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Editar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Editar adulto" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Asignar a unidad" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Descargar certificado" }),
    ).not.toBeInTheDocument();
    expect(downloadPrivatePhoto).not.toHaveBeenCalled();
  });

  it("renders the beneficiary profile header with only authorized actions and progression navigation", async () => {
    vi.mocked(getBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 8,
        persona,
        rama_actual: 2,
        rama_nombre: "Tropa",
        unidad: 9,
        unidad_nombre: "Pumas",
        grupo_nombre: "Grupo Norte",
        fecha_ingreso: "2020-03-01",
        registros_progresion_recientes: [],
      },
      meta: { permissions },
    });
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({
      url: "blob:beneficiario",
      filename: "beneficiario.jpg",
    });
    vi.mocked(getProgresiones).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/beneficiarios/:beneficiarioId",
        "/app/personas/beneficiarios/8",
        <BeneficiarioDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ana María Rojas Soto" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Beneficiario")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Información del beneficiario" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Calle Scout 10")).toBeInTheDocument();
    expect(screen.getByText("Tropa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute(
      "href",
      "/app/personas/beneficiarios/8/editar",
    );
    expect(
      screen.queryByRole("link", { name: "Asignar unidad" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Progresiones" })).toHaveAttribute(
      "href",
      "#progresiones",
    );
    fireEvent.click(screen.getByRole("link", { name: "Progresiones" }));
    expect(
      await screen.findByRole("heading", { name: "Progresiones" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No hay registros de progresión disponibles."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver todos los registros" }),
    ).toHaveAttribute("href", "/app/personas/beneficiarios/8/progresiones");
    await screen.findByAltText("Foto de Ana María Rojas Soto");
    expect(downloadPrivatePhoto).toHaveBeenCalledWith(42);
  });

  it("fails closed for beneficiary header actions and private photos", async () => {
    vi.mocked(getBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 8, persona, rama_nombre: "Tropa", unidad_nombre: "Pumas" },
      meta: {
        permissions: {
          can_edit: false,
          can_reassign_unit: false,
          can_manage_progression: false,
          can_download_photo: false,
        },
      },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/beneficiarios/:beneficiarioId",
        "/app/personas/beneficiarios/8",
        <BeneficiarioDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ana María Rojas Soto" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Editar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Asignar unidad" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Progresiones" }),
    ).not.toBeInTheDocument();
    expect(downloadPrivatePhoto).not.toHaveBeenCalled();
  });

  it("shows an authorized guardian detail from the beneficiary navigation", async () => {
    vi.mocked(getBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 8, persona, rama_nombre: "Tropa", unidad_nombre: "Pumas" },
      meta: { permissions },
    });
    vi.mocked(getApoderadosBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: [
        {
          id: 11,
          apoderado: 9,
          apoderado_persona_nombre: "Luis Tutor",
          beneficiario: 8,
          beneficiario_persona_nombre: "Ana María Rojas Soto",
          parentesco: "TUTOR",
          autoriza_salidas_terreno: true,
          fecha_autorizacion: "2026-01-15",
        },
      ],
      meta: { count: 1, next: null, previous: null },
    });
    vi.mocked(getApoderado).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        id: 9,
        persona: { ...persona, nombres: "Luis", apellidos: "Tutor" },
      },
      meta: { permissions },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/beneficiarios/:beneficiarioId",
        "/app/personas/beneficiarios/8#apoderado",
        <BeneficiarioDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Apoderado" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Luis Tutor" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("TUTOR")).toBeInTheDocument();
    expect(screen.getByText("Autoriza salidas a terreno")).toBeInTheDocument();
    expect(getApoderadosBeneficiario).toHaveBeenCalledWith(8);
    expect(getApoderado).toHaveBeenCalledWith(9);
  });

  it("shows the scoped medical list from beneficiary navigation", async () => {
    vi.mocked(listFichasMedicas).mockResolvedValue({
      success: true,
      message: "OK",
      data: [],
      meta: { count: 0, next: null, previous: null },
    });
    vi.mocked(getBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 8, persona, rama_nombre: "Tropa", unidad_nombre: "Pumas" },
      meta: { permissions: { ...permissions, can_view_medical_records: true } },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/beneficiarios/:beneficiarioId",
        "/app/personas/beneficiarios/8#ficha-medica",
        <BeneficiarioDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ficha médica" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No hay fichas médicas registradas."),
    ).toBeInTheDocument();
    expect(listFichasMedicas).toHaveBeenCalledWith(
      8,
      1,
      expect.any(AbortSignal),
    );
  });

  it("renders a guardian detail from the nested persona contract and downloads its photo by persona ID", async () => {
    vi.mocked(getApoderado).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 9, persona, es_miembro_comite: true, rol_comite: "TESORERO" },
      meta: { permissions },
    });
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({
      url: "blob:apoderado",
      filename: "apoderado.jpg",
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/apoderados/:apoderadoId",
        "/app/personas/apoderados/9",
        <ApoderadoDetailPage />,
      ),
    );

    expect(
      await screen.findByRole("heading", { name: "Ana María Rojas Soto" }),
    ).toBeInTheDocument();
    expect(screen.getByText("+56912345678")).toBeInTheDocument();
    expect(screen.getByText("TESORERO")).toBeInTheDocument();
    await screen.findByAltText("Foto de Ana María Rojas Soto");
    expect(downloadPrivatePhoto).toHaveBeenCalledWith(42);
  });

  it("navigates a guardian detail to its scoped beneficiaries and only exposes relation editing with its capability", async () => {
    vi.mocked(getApoderado).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 9, persona, es_miembro_comite: false, rol_comite: "" },
      meta: {
        permissions: {
          ...permissions,
          can_edit_relationships: true,
          can_manage_beneficiaries: true,
        },
      },
    });
    vi.mocked(getApoderadoBeneficiarios).mockResolvedValue({
      success: true,
      message: "OK",
      data: [
        {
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
        },
      ],
      meta: { count: 1, next: null, previous: null },
    });
    renderWithQueryClient(
      detailRoute(
        "/app/personas/apoderados/:apoderadoId",
        "/app/personas/apoderados/9",
        <ApoderadoDetailPage />,
      ),
    );

    const information = await screen.findByRole("link", {
      name: "Información del apoderado",
    });
    expect(information).toHaveAttribute("aria-current", "location");
    const manageBeneficiaries = screen
      .getAllByRole("link", { name: "Beneficiarios" })
      .find(
        (link) =>
          link.getAttribute("href") ===
          "/app/personas/apoderados/9/beneficiarios",
      );
    if (!manageBeneficiaries)
      throw new Error("No se encontró la acción de gestionar beneficiarios");
    expect(manageBeneficiaries).toHaveAttribute(
      "href",
      "/app/personas/apoderados/9/beneficiarios",
    );
    const beneficiarySection = screen
      .getAllByRole("link", { name: "Beneficiarios" })
      .find((link) => link.getAttribute("href") === "#beneficiarios");
    if (!beneficiarySection)
      throw new Error("No se encontró la navegación a beneficiarios");
    fireEvent.click(beneficiarySection);

    expect(
      await screen.findByRole("heading", { name: /Beneficiarios asociados/ }),
    ).toBeInTheDocument();
    expect(getApoderadoBeneficiarios).toHaveBeenCalledWith(9, 1);
    expect(
      await screen.findByRole("link", { name: "Ben Uno" }),
    ).toHaveAttribute("href", "/app/personas/beneficiarios/8");
    expect(screen.getByText(/Pumas/)).toBeInTheDocument();
    expect(screen.queryByText("11.111.111-1")).not.toBeInTheDocument();
  });

  it("shows an account state instead of a missing-person error when the user has no persona", () => {
    const value = {
      status: "authenticated" as const,
      user: {
        id: 1,
        username: "sin-persona",
        email: "",
        first_name: "",
        last_name: "",
        is_staff: false,
        is_superuser: false,
        persona_id: null,
        responsable_grupo_ids: [],
        unidad_roles: [],
        is_apoderado: false,
      },
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
    };
    renderWithQueryClient(
      <AuthContext value={value}>
        <MemoryRouter>
          <OwnPersonaPage />
        </MemoryRouter>
      </AuthContext>,
    );

    expect(
      screen.getByRole("heading", { name: "Mi perfil" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Tu cuenta no tiene una persona asociada."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Ficha no encontrada")).not.toBeInTheDocument();
  });

  it("downloads and renders the authorized cover on an own profile", async () => {
    const { getPersona } = await import("../../../../api/personasApi");
    vi.mocked(getPersona).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        ...persona,
        portada_disponible: true,
        updated_at: "2026-12-01T10:38:35Z",
      },
      meta: {
        permissions: {
          can_edit: true,
          can_download_photo: true,
          can_download_portada: true,
        },
      },
    });
    vi.mocked(downloadPrivatePersonaCover).mockResolvedValue({
      url: "blob:portada-propia",
      filename: "portada.png",
    });
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({
      url: "blob:foto-propia",
      filename: "foto.png",
    });

    renderWithQueryClient(
      detailRoute(
        "/app/perfil",
        "/app/perfil",
        <PersonaDetailPage own forcedId={42} />,
      ),
    );

    await waitFor(() =>
      expect(downloadPrivatePersonaCover).toHaveBeenCalledWith(42),
    );
    expect(
      document.querySelector('img[src="blob:portada-propia"]'),
    ).toBeInTheDocument();
  });

  it("does not request a cover when its download capability is denied", async () => {
    const { getPersona } = await import("../../../../api/personasApi");
    vi.mocked(getPersona).mockResolvedValue({
      success: true,
      message: "OK",
      data: { ...persona, portada_disponible: true },
      meta: { permissions: { can_edit: true, can_download_portada: false } },
    });

    renderWithQueryClient(
      detailRoute(
        "/app/perfil",
        "/app/perfil",
        <PersonaDetailPage own forcedId={42} />,
      ),
    );

    await screen.findByRole("heading", { name: "Ana María Rojas Soto" });
    expect(downloadPrivatePersonaCover).not.toHaveBeenCalled();
    expect(
      document.querySelector('img[src="/images/default-bg.jpg"]'),
    ).toBeInTheDocument();
  });

  it("announces an unavailable private photo when the authorized download fails", async () => {
    vi.mocked(getAdulto).mockResolvedValue({
      success: true,
      message: "OK",
      data: { id: 7, persona, rol_principal: "GUIA" },
      meta: { permissions },
    });
    vi.mocked(downloadPrivatePhoto).mockRejectedValue(new Error("unavailable"));
    renderWithQueryClient(
      detailRoute(
        "/app/personas/adultos/:adultoId",
        "/app/personas/adultos/7",
        <AdultoDetailPage />,
      ),
    );

    await screen.findByAltText("Avatar predeterminado");
    expect(downloadPrivatePhoto).toHaveBeenCalledWith(42);
    expect(
      screen.queryByRole("heading", { name: "Asignaciones de unidad" }),
    ).not.toBeInTheDocument();
  });
});
