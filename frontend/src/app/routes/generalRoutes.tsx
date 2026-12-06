import { Route } from "react-router-dom";

import { ChangePasswordPage } from "../../features/auth/pages/ChangePasswordPage";
import { RequireAuth } from "../../features/auth/guards/RequireAuth";
import { DashboardPage } from "../../features/dashboard/DashboardPage";
import { GrupoDetailPage } from "../../features/grupos/GrupoDetailPage";
import { OwnGrupoPage } from "../../features/grupos/OwnGrupoPage";
import { GruposPage } from "../../features/grupos/GruposPage";
import { HealthPage } from "../../features/health/HealthPage";
import { OwnPersonaPage } from "../../features/personas/pages/OwnPersonaPage";
import { PersonaFormPage } from "../../features/personas/pages/PersonaFormPage";
import { AppPage } from "../layouts/AppPage";
import { ForbiddenPage } from "../pages/ForbiddenPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { PlaceholderPage } from "../pages/PlaceholderPage";

export function generalRoutes() {
  return (
    <>
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppPage navItemId="dashboard">
              <DashboardPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/grupo"
        element={
          <RequireAuth>
            <AppPage navItemId="grupo">
              <OwnGrupoPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/grupos"
        element={
          <RequireAuth>
            <AppPage navItemId="grupos">
              <GruposPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/grupos/:grupoId"
        element={
          <RequireAuth>
            <AppPage navItemId="grupos">
              <GrupoDetailPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/perfil/editar"
        element={
          <RequireAuth>
            <AppPage navItemId="perfil">
              <PersonaFormPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/perfil/cambiar-contrasena"
        element={
          <RequireAuth>
            <AppPage navItemId="perfil">
              <ChangePasswordPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/formacion"
        element={
          <RequireAuth>
            <AppPage navItemId="formacion">
              <PlaceholderPage
                title="Formacion"
                description="El modulo de formacion estara disponible proximamente."
              />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/perfil"
        element={
          <RequireAuth>
            <AppPage navItemId="perfil">
              <OwnPersonaPage />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/health" element={<HealthPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </>
  );
}
