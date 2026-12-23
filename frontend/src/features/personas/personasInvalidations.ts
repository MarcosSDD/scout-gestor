import type { QueryClient } from "@tanstack/react-query";

import { dashboardQueryKeys } from "../dashboard/dashboardQueryKeys";
import { gruposQueryKeys } from "../grupos/gruposQueryKeys";
import { unidadesQueryKeys } from "../unidades/unidadesQueryKeys";
import { personasQueryKeys } from "./personasQueryKeys";

function invalidate(queryClient: QueryClient, queryKey: readonly unknown[]) {
  void queryClient.invalidateQueries({ queryKey });
}

export function invalidatePersonaScopes(
  queryClient: QueryClient,
  scopes: {
    personaId?: number;
    beneficiarioId?: number;
    adultoId?: number;
  } = {},
) {
  if (scopes.personaId) {
    invalidate(queryClient, personasQueryKeys.persona(scopes.personaId));
  }
  if (scopes.beneficiarioId) {
    invalidate(
      queryClient,
      personasQueryKeys.beneficiario(scopes.beneficiarioId),
    );
    invalidate(
      queryClient,
      personasQueryKeys.beneficiarioEdicion(scopes.beneficiarioId),
    );
    invalidate(queryClient, dashboardQueryKeys.all);
  }
  if (scopes.adultoId) {
    invalidate(queryClient, personasQueryKeys.adulto(scopes.adultoId));
  }
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateBeneficiarioAlta(queryClient: QueryClient) {
  invalidate(queryClient, personasQueryKeys.all);
  invalidate(queryClient, unidadesQueryKeys.all);
  invalidate(queryClient, personasQueryKeys.altaUnidades);
  invalidate(queryClient, dashboardQueryKeys.all);
}

export function invalidateBeneficiarioExistenteAlta(queryClient: QueryClient) {
  invalidate(queryClient, personasQueryKeys.all);
  invalidate(queryClient, unidadesQueryKeys.all);
  invalidate(queryClient, dashboardQueryKeys.all);
}

export function invalidateApoderadoAlta(queryClient: QueryClient) {
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateBeneficiarioApoderados(
  queryClient: QueryClient,
  beneficiarioId: number,
) {
  invalidate(
    queryClient,
    personasQueryKeys.apoderadosBeneficiario(beneficiarioId),
  );
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateApoderadoBeneficiarios(
  queryClient: QueryClient,
  apoderadoId: number,
) {
  invalidate(
    queryClient,
    personasQueryKeys.apoderadoBeneficiariosAll(apoderadoId),
  );
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateAdultoAlta(queryClient: QueryClient) {
  invalidate(queryClient, personasQueryKeys.adultos);
  invalidate(queryClient, personasQueryKeys.altaAdultoUnidades);
  invalidate(queryClient, unidadesQueryKeys.all);
  invalidate(queryClient, gruposQueryKeys.all);
  invalidate(queryClient, dashboardQueryKeys.all);
}

export function invalidateAdultoEdicion(
  queryClient: QueryClient,
  adultoId: number,
) {
  invalidate(queryClient, personasQueryKeys.adultoEdicion(adultoId));
  invalidatePersonaScopes(queryClient, { adultoId });
  invalidate(queryClient, unidadesQueryKeys.all);
  invalidate(queryClient, gruposQueryKeys.all);
  invalidate(queryClient, dashboardQueryKeys.all);
}

export function invalidateAdultoInvitation(
  queryClient: QueryClient,
  adultoId: number,
) {
  invalidate(queryClient, personasQueryKeys.adulto(adultoId));
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateApoderadoEdicion(
  queryClient: QueryClient,
  apoderadoId: number,
) {
  invalidate(queryClient, personasQueryKeys.apoderadoEdicion(apoderadoId));
  invalidate(queryClient, personasQueryKeys.apoderado(apoderadoId));
  invalidate(
    queryClient,
    personasQueryKeys.apoderadoBeneficiariosAll(apoderadoId),
  );
  invalidate(queryClient, personasQueryKeys.all);
}

export function invalidateBeneficiarioAsignacion(
  queryClient: QueryClient,
  beneficiarioId: number,
) {
  invalidatePersonaScopes(queryClient, { beneficiarioId });
  invalidate(queryClient, unidadesQueryKeys.lists());
  invalidate(queryClient, gruposQueryKeys.all);
}

export function invalidateBeneficiarioDeactivation(
  queryClient: QueryClient,
  beneficiarioId: number,
) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: personasQueryKeys.beneficiario(beneficiarioId),
    }),
    queryClient.invalidateQueries({
      queryKey: personasQueryKeys.beneficiarioEdicion(beneficiarioId),
    }),
    queryClient.invalidateQueries({ queryKey: personasQueryKeys.apoderadosBeneficiario(beneficiarioId) }),
    queryClient.invalidateQueries({ queryKey: personasQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: unidadesQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: gruposQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all }),
  ]);
}

export function invalidateProgresion(
  queryClient: QueryClient,
  beneficiarioId: number,
  progresionId?: number,
) {
  invalidate(
    queryClient,
    personasQueryKeys.progresiones(beneficiarioId),
  );
  if (progresionId) {
    invalidate(queryClient, personasQueryKeys.progresion(progresionId));
  }
  invalidatePersonaScopes(queryClient, { beneficiarioId });
}
