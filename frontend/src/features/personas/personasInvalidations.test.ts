import type { QueryClient } from "@tanstack/react-query";

import { createTestQueryClient } from "../../test/renderWithQueryClient";
import { dashboardQueryKeys } from "../dashboard/dashboardQueryKeys";
import {
  invalidateBeneficiarioAlta,
  invalidateBeneficiarioAsignacion,
  invalidateBeneficiarioDeactivation,
  invalidateBeneficiarioExistenteAlta,
  invalidatePersonaScopes,
} from "./personasInvalidations";

const invalidations: [string, (client: QueryClient) => unknown][] = [
  ["alta con apoderado nuevo", invalidateBeneficiarioAlta],
  ["alta con apoderado existente", invalidateBeneficiarioExistenteAlta],
  ["edición compuesta", (client) => invalidatePersonaScopes(client, { beneficiarioId: 9 })],
  ["reasignación de unidad", (client) => invalidateBeneficiarioAsignacion(client, 9)],
  ["baja o reactivación", (client) => invalidateBeneficiarioDeactivation(client, 9)],
];

describe("medical coverage invalidation", () => {
  it.each(invalidations)("refreshes group dashboards after %s", async (_label, invalidate) => {
    const client = createTestQueryClient();
    const key = [...dashboardQueryKeys.all, "grupo", 7];
    client.setQueryData(key, { cobertura_fichas_medicas: null });

    await invalidate(client);

    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    client.clear();
  });
});
