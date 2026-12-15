import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import { createFichaMedica, getFichaMedica, listFichaMedicaAdjuntos, updateFichaMedica, type FichaMedica } from "../../../../api/saludApi";
import { renderWithQueryClient } from "../../../../test/renderWithQueryClient";
import { useBeneficiarioDetailQuery } from "../../beneficiarios/hooks/useBeneficiariosQueries";
import { initialFichaMedicaValues, payloadFromValues } from "../schemas/fichaMedicaSchema";
import { FichaMedicaPage } from "./FichaMedicaPage";

vi.mock("../../../../api/saludApi", () => ({ createFichaMedica: vi.fn(), getFichaMedica: vi.fn(), updateFichaMedica: vi.fn(), listFichaMedicaAdjuntos: vi.fn(), uploadFichaMedicaAdjunto: vi.fn() }));
vi.mock("../../beneficiarios/hooks/useBeneficiariosQueries", () => ({ useBeneficiarioDetailQuery: vi.fn() }));

const record: FichaMedica = {
  ...payloadFromValues({ ...initialFichaMedicaValues(), declarante_nombre: "Tutora", declarante_relacion: "Madre", declarante_telefono: "12345", responsable_unidad_nombre: "Dirigente", declaracion_aceptada: true }),
  id: 10, created_at: "2026-12-14T10:30:00Z", updated_at: "2026-12-14T10:30:00Z",
  snapshot: { beneficiario_id: 9, persona: { id: 3, rut: "12345678-5", nombres: "Ana", apellidos: "Scout", nombre_social: null, fecha_nacimiento: "2012-01-01", edad: 14 }, organizacion: { unidad_nombre: "Manada", rama_nombre: "Lobatos", grupo_nombre: "Bosque", zona: "Zona", distrito: "Distrito" } },
};

function renderPage(mode: "create" | "edit" | "view") {
  const path = "/app/personas/beneficiarios/9/fichas-medicas/";
  const suffix = mode === "create" ? "nueva" : mode === "edit" ? "10/editar" : "10";
  const router = createMemoryRouter([
    { path: "/app/personas/beneficiarios/:beneficiarioId/fichas-medicas/nueva", element: <FichaMedicaPage mode="create" /> },
    { path: "/app/personas/beneficiarios/:beneficiarioId/fichas-medicas/:fichaId/editar", element: <FichaMedicaPage mode="edit" /> },
    { path: "/app/personas/beneficiarios/:beneficiarioId/fichas-medicas/:fichaId", element: <FichaMedicaPage mode="view" /> },
    { path: "/app/personas/beneficiarios/:beneficiarioId", element: <p>Perfil del beneficiario</p> },
  ], { initialEntries: [`${path}${suffix}`] });
  return renderWithQueryClient(<RouterProvider router={router} />);
}

describe("FichaMedicaPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useBeneficiarioDetailQuery).mockReturnValue({
      data: { data: { id: 9, persona: { id: 3, nombres: "Ana", apellidos: "Scout" }, grupo_nombre: "Bosque", unidad_nombre: "Manada" }, meta: { permissions: { can_view_medical_records: true } } },
      isLoading: false, error: null,
    } as never);
    vi.mocked(getFichaMedica).mockResolvedValue({ success: true, message: "OK", data: record });
    vi.mocked(createFichaMedica).mockResolvedValue({ success: true, message: "OK", data: record });
    vi.mocked(updateFichaMedica).mockResolvedValue({ success: true, message: "OK", data: record });
    vi.mocked(listFichaMedicaAdjuntos).mockResolvedValue({ success: true, message: "OK", data: [] });
  });

  it("shows all AGSCh blocks, validates declaration and creates the record", async () => {
    const user = userEvent.setup();
    renderPage("create");
    expect(screen.getByRole("heading", { name: "Nueva ficha médica" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Regulación emocional/ })).toBeInTheDocument();
    expect(screen.getByLabelText("¿Tiene alergias?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar ficha médica" }));
    expect(createFichaMedica).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Nombre del titular, tutor/a o apoderado/a que declara"), "Tutora");
    await user.type(screen.getByLabelText("Relación del declarante"), "Madre");
    await user.type(screen.getByLabelText("Teléfono de contacto del declarante"), "12345");
    await user.type(screen.getByLabelText("Dirigente / guiadora responsable"), "Dirigente");
    await user.click(screen.getByRole("checkbox", { name: /He recibido y verificado/ }));
    await user.click(screen.getByRole("checkbox", { name: "Asma" }));
    await user.click(screen.getByRole("button", { name: "Guardar ficha médica" }));
    await waitFor(() => expect(createFichaMedica).toHaveBeenCalledWith(9, expect.objectContaining({
      datos: expect.objectContaining({ enfermedades: expect.objectContaining({ seleccionadas: ["ASMA"] }) }),
      declaracion_aceptada: true,
    })));
    expect(await screen.findByText("Perfil del beneficiario")).toBeInTheDocument();
  });

  it("sends the original revision, not snapshot or date, on an authorized edit", async () => {
    const user = userEvent.setup();
    renderPage("edit");
    expect(await screen.findByText(`Fecha original: ${record.fecha_llenado} (no modificable)`)).toBeInTheDocument();
    expect(screen.getByText(/RUN: 12345678-5/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Nacionalidad"));
    await user.type(screen.getByLabelText("Nacionalidad"), "Chilena");
    await user.click(screen.getByRole("checkbox", { name: /He recibido y verificado/ }));
    await user.click(screen.getByRole("button", { name: "Guardar cambios y renovar declaración" }));
    await waitFor(() => expect(updateFichaMedica).toHaveBeenCalledWith(10, expect.objectContaining({ version: record.updated_at, declaracion_aceptada: true })));
    expect(vi.mocked(updateFichaMedica).mock.calls[0][1]).not.toHaveProperty("snapshot");
    expect(vi.mocked(updateFichaMedica).mock.calls[0][1]).not.toHaveProperty("fecha_llenado");
  });

  it("keeps entered values after an optimistic-lock conflict", async () => {
    vi.mocked(updateFichaMedica).mockRejectedValue({ success: false, error: { code: "conflict", message: "Conflicto", status: 409, details: {} } });
    const user = userEvent.setup();
    renderPage("edit");
    await screen.findByText(`Fecha original: ${record.fecha_llenado} (no modificable)`);
    await user.type(screen.getByLabelText("Nacionalidad"), "Chilena");
    await user.click(screen.getByRole("checkbox", { name: /He recibido y verificado/ }));
    await user.click(screen.getByRole("button", { name: "Guardar cambios y renovar declaración" }));
    expect(await screen.findByText(/Otra persona modificó esta ficha/)).toBeInTheDocument();
    expect(screen.getByLabelText("Nacionalidad")).toHaveValue("Chilena");
  });

  it("does not render sensitive data for a record linked to a different beneficiary", async () => {
    vi.mocked(getFichaMedica).mockResolvedValue({ success: true, message: "OK", data: { ...record, snapshot: { ...record.snapshot, beneficiario_id: 11 } } });
    renderPage("view");
    expect(await screen.findByRole("alert")).toHaveTextContent("no está disponible");
    expect(screen.queryByText(/RUN: 12345678-5/)).not.toBeInTheDocument();
  });
});
