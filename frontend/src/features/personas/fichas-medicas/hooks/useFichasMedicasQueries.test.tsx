import { renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { getFichaMedica, listFichasMedicas, type FichaMedica } from "../../../../api/saludApi";
import { useFichaMedicaDetail, useFichasMedicasList } from "./useFichasMedicasQueries";

vi.mock("../../../../api/saludApi", () => ({ getFichaMedica: vi.fn(), listFichasMedicas: vi.fn() }));

describe("solicitudes médicas locales", () => {
  beforeEach(() => vi.clearAllMocks());

  it("removes the previous record immediately when the route changes and aborts its request", async () => {
    const first = { id: 1, snapshot: { beneficiario_id: 1 } } as FichaMedica;
    let resolveSecond!: (value: { data: FichaMedica; message: string; success: true }) => void;
    vi.mocked(getFichaMedica).mockResolvedValueOnce({ data: first, message: "OK", success: true })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    const { result, rerender, unmount } = renderHook(({ id }) => useFichaMedicaDetail(id), { initialProps: { id: 1 } });
    await waitFor(() => expect(result.current.data?.id).toBe(1));
    const firstSignal = vi.mocked(getFichaMedica).mock.calls[0][1];
    rerender({ id: 2 });
    expect(firstSignal?.aborted).toBe(true);
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(true);
    resolveSecond({ data: { ...first, id: 2 }, message: "OK", success: true });
    await waitFor(() => expect(result.current.data?.id).toBe(2));
    unmount();
    expect(vi.mocked(getFichaMedica).mock.calls[1][1]?.aborted).toBe(true);
  });

  it("does not show records from a previous beneficiary while its list loads", async () => {
    vi.mocked(listFichasMedicas).mockResolvedValueOnce({ data: [{ id: 1, schema_version: "v1", fecha_llenado: "2026-01-01", created_at: "", updated_at: "" }], meta: { count: 1, next: null, previous: null }, message: "OK", success: true })
      .mockImplementationOnce(() => new Promise(() => {}));
    const { result, rerender } = renderHook(({ beneficiary }) => useFichasMedicasList(beneficiary, 1), { initialProps: { beneficiary: 1 } });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    rerender({ beneficiary: 2 });
    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(true);
  });
});
