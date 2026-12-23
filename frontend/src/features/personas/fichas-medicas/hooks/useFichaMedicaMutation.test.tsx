import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";

import { createFichaMedica, updateFichaMedica } from "../../../../api/saludApi";
import { createTestQueryClient } from "../../../../test/renderWithQueryClient";
import { dashboardQueryKeys } from "../../../dashboard/dashboardQueryKeys";
import { initialFichaMedicaValues, payloadFromValues } from "../schemas/fichaMedicaSchema";
import { useFichaMedicaMutation } from "./useFichaMedicaMutation";

vi.mock("../../../../api/saludApi", () => ({
  createFichaMedica: vi.fn(),
  updateFichaMedica: vi.fn(),
}));

function setup(fichaId?: number) {
  const client = createTestQueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return {
    client,
    invalidate,
    ...renderHook(() => useFichaMedicaMutation(9, fichaId), { wrapper }),
  };
}

describe("useFichaMedicaMutation dashboard coverage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("invalidates aggregate coverage only after successful creation", async () => {
    const payload = payloadFromValues(initialFichaMedicaValues());
    const response = { success: true, message: "OK", data: { ...payload, id: 10 } } as Awaited<ReturnType<typeof createFichaMedica>>;
    vi.mocked(createFichaMedica).mockResolvedValueOnce(response);
    const { result, client, invalidate } = setup();
    const key = [...dashboardQueryKeys.all, "grupo", 7];
    client.setQueryData(key, { coverage: 0 });

    await act(async () => {
      expect(await result.current.save(payload)).toBe(response);
    });

    expect(createFichaMedica).toHaveBeenCalledWith(9, payload);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: dashboardQueryKeys.all });
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(result.current.pending).toBe(false);
    // Clinical payloads and responses never enter the shared query cache.
    expect(client.getQueryData(key)).toEqual({ coverage: 0 });
    expect(client.getQueryCache().getAll()).toHaveLength(1);
  });

  it("does not invalidate coverage when creation fails", async () => {
    const error = new Error("Sin acceso");
    vi.mocked(createFichaMedica).mockRejectedValueOnce(error);
    const { result, invalidate } = setup();

    await act(async () => {
      await expect(result.current.save(payloadFromValues(initialFichaMedicaValues()))).rejects.toBe(error);
    });

    expect(invalidate).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });

  it("preserves the revision and immutable date rules on edit", async () => {
    const payload = payloadFromValues(initialFichaMedicaValues());
    vi.mocked(updateFichaMedica).mockResolvedValueOnce({ success: true, message: "OK", data: {} } as Awaited<ReturnType<typeof updateFichaMedica>>);
    const { result, invalidate } = setup(10);

    await act(async () => {
      await result.current.save(payload, "2026-12-14T10:30:00Z");
    });

    expect(updateFichaMedica).toHaveBeenCalledWith(10, expect.objectContaining({ version: "2026-12-14T10:30:00Z" }));
    expect(vi.mocked(updateFichaMedica).mock.calls[0][1]).not.toHaveProperty("fecha_llenado");
    expect(createFichaMedica).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
