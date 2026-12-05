import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { bajaApoderadoBeneficiario, patchBeneficiarioAsignacion, createAdultoAlta } from "../../../../api/personasApi";
import { createTestQueryClient } from "../../../../test/renderWithQueryClient";
import { useAdultoAltaMutation } from "../../adultos/hooks/useAdultosMutations";
import { useBajaApoderadoBeneficiarioMutation } from "../../apoderados/hooks/useApoderadosMutations";
import { useAsignacionMutation } from "../../beneficiarios/hooks/useBeneficiariosMutations";
import { dashboardQueryKeys } from "../../../dashboard/dashboardQueryKeys";
import { gruposQueryKeys } from "../../../grupos/gruposQueryKeys";
import { unidadesQueryKeys } from "../../../unidades/unidadesQueryKeys";
import { personasQueryKeys } from "../../personasQueryKeys";

vi.mock("../../../../api/personasApi", () => ({
  patchBeneficiarioAsignacion: vi.fn(),
  createAdultoAlta: vi.fn(),
  bajaApoderadoBeneficiario: vi.fn(),
}));

describe("useAsignacionMutation", () => {
  it("invalida datos de persona, grupos y dashboard tras reasignar", async () => {
    vi.mocked(patchBeneficiarioAsignacion).mockResolvedValue({
      success: true,
      message: "OK",
      data: {},
    } as Awaited<ReturnType<typeof patchBeneficiarioAsignacion>>);
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    }
    const { result } = renderHook(() => useAsignacionMutation(8), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({ rama_actual: 2, unidad: 4 });
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: personasQueryKeys.beneficiario(8),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: unidadesQueryKeys.lists(),
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: gruposQueryKeys.all });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: dashboardQueryKeys.all,
    });
  });
});

describe("useAdultoAltaMutation", () => {
  it("invalida listas de adultos, opciones de alta, unidades, grupos y dashboard tras crear", async () => {
    vi.mocked(createAdultoAlta).mockResolvedValue({
      success: true,
      message: "OK",
      data: {
        adulto: { id: 9, persona: 77 },
        asignacion: { id: 3, unidad: 12, rol: "ASISTENTE" },
      },
    } as Awaited<ReturnType<typeof createAdultoAlta>>);
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
    }
    const { result } = renderHook(() => useAdultoAltaMutation(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({
        unidad: 12,
        rol_unidad: "ASISTENTE",
        rut: "12.345.678-5",
        nombres: "Nueva",
        apellidos: "Dirigente",
        fecha_nacimiento: "1995-05-05",
        sexo: "F",
        direccion: "D",
        telefono: "T",
        certificado_inhabilidades: new File(["x"], "certificado.pdf", { type: "application/pdf" }),
        certificado_vigencia_hasta: "2030-01-01",
      });
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: personasQueryKeys.adultos,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: personasQueryKeys.altaAdultoUnidades,
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: unidadesQueryKeys.all });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: gruposQueryKeys.all });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: dashboardQueryKeys.all,
    });
  });
});

describe("useBajaApoderadoBeneficiarioMutation", () => {
  it("invalida todas las páginas de relaciones del apoderado tras desasociar", async () => {
    vi.mocked(bajaApoderadoBeneficiario).mockResolvedValue({
      success: true,
      message: "OK",
      data: {},
    } as Awaited<ReturnType<typeof bajaApoderadoBeneficiario>>);
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    function Wrapper({ children }: PropsWithChildren) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    }
    const { result } = renderHook(() => useBajaApoderadoBeneficiarioMutation(9), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ id: 13, motivo: "Cambio de responsable" });
    });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: personasQueryKeys.apoderadoBeneficiariosAll(9),
    });
  });
});
