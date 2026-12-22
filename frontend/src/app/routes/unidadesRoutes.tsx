import type { ReactNode } from "react";
import { Route } from "react-router-dom";

import { RequireAuth } from "../../features/auth/guards/RequireAuth";
import { UnidadDetailPage } from "../../features/unidades/pages/UnidadDetailPage";
import { UnidadesPage } from "../../features/unidades/pages/UnidadesPage";
import { AppPage } from "../layouts/AppPage";
import {
  LazyAdultoRolForm,
  LazyCicloDetail,
  LazyCicloForm,
  LazyMiembroForm,
  LazySubgrupoForm,
  LazyUnidadForm,
  StructuralFormSuspense,
} from "./structuralFormPages";

function unidadRoute(path: string, element: ReactNode) {
  return (
    <Route
      key={path}
      path={path}
      element={
        <RequireAuth>
          <AppPage navItemId="unidades">{element}</AppPage>
        </RequireAuth>
      }
    />
  );
}

export function unidadesRoutes() {
  return (
    <>
      {unidadRoute("/app/unidades", <UnidadesPage />)}
      {unidadRoute(
        "/app/unidades/nueva",
        <StructuralFormSuspense>
          <LazyUnidadForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/editar",
        <StructuralFormSuspense>
          <LazyUnidadForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/ciclos/nuevo",
        <StructuralFormSuspense><LazyCicloForm /></StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/ciclos/:cicloId/editar",
        <StructuralFormSuspense><LazyCicloForm /></StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/ciclos/:cicloId",
        <StructuralFormSuspense label="Cargando ciclo…">
          <LazyCicloDetail />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/subgrupos/nuevo",
        <StructuralFormSuspense>
          <LazySubgrupoForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/adultos/nuevo",
        <StructuralFormSuspense>
          <LazyAdultoRolForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/:unidadId/subgrupos/:subgrupoId/miembros/nuevo",
        <StructuralFormSuspense>
          <LazyMiembroForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/subgrupos/:subgrupoId/editar",
        <StructuralFormSuspense>
          <LazySubgrupoForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/miembros/:miembroId/reasignar",
        <StructuralFormSuspense>
          <LazyMiembroForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute(
        "/app/unidades/adultos/:asignacionId/editar",
        <StructuralFormSuspense>
          <LazyAdultoRolForm />
        </StructuralFormSuspense>,
      )}
      {unidadRoute("/app/unidades/:unidadId", <UnidadDetailPage />)}
    </>
  );
}
