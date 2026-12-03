import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useMatch } from "react-router-dom";

import { AppShell } from "./layouts/AppShell";
import {
  canSeeNavItem,
  getNavItemById,
  type ShellNavItemId,
} from "./layouts/navigation";
import { LoginPage } from "../features/auth/pages/LoginPage";
import { ForgotPasswordPage } from "../features/auth/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "../features/auth/pages/ResetPasswordPage";
import { ChangePasswordPage } from "../features/auth/pages/ChangePasswordPage";
import { RequireAuth } from "../features/auth/guards/RequireAuth";
import { useAuth } from "../features/auth/hooks/useAuth";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { ForbiddenPage } from "./pages/ForbiddenPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { GrupoDetailPage } from "../features/grupos/GrupoDetailPage";
import { GruposPage } from "../features/grupos/GruposPage";
import { HealthPage } from "../features/health/HealthPage";
import { PersonasLayout } from "../features/personas/PersonasLayout";
import { PersonaDetailPage } from "../features/personas/pages/PersonaDetailPage";
import { OwnPersonaPage } from "../features/personas/pages/OwnPersonaPage";
import { PersonaFormPage } from "../features/personas/pages/PersonaFormPage";
import { AdultoDetailPage } from "../features/personas/adultos/pages/AdultoDetailPage";
import { AdultosPage } from "../features/personas/adultos/pages/AdultosPage";
import { CertificadoFormPage } from "../features/personas/adultos/pages/CertificadoFormPage";
import { ApoderadoDetailPage } from "../features/personas/apoderados/pages/ApoderadoDetailPage";
import { ApoderadoFormPage } from "../features/personas/apoderados/pages/ApoderadoFormPage";
import { ApoderadosPage } from "../features/personas/apoderados/pages/ApoderadosPage";
import { AsignacionFormPage } from "../features/personas/beneficiarios/pages/AsignacionFormPage";
import { BeneficiarioDetailPage } from "../features/personas/beneficiarios/pages/BeneficiarioDetailPage";
import { BeneficiarioFormPage } from "../features/personas/beneficiarios/pages/BeneficiarioFormPage";
import { BeneficiariosPage } from "../features/personas/beneficiarios/pages/BeneficiariosPage";
import { NuevoBeneficiarioPage } from "../features/personas/beneficiarios/pages/NuevoBeneficiarioPage";
import { AdultoEdicionPage } from "../features/personas/adultos/pages/AdultoEdicionPage";
import { ApoderadoAltaPage } from "../features/personas/apoderados/pages/ApoderadoAltaPage";
import { ApoderadoBeneficiariosManagerPage } from "../features/personas/apoderados/pages/ApoderadoBeneficiariosManagerPage";
import { AdultoAltaPage } from "../features/personas/adultos/pages/AdultoAltaPage";
import { AdultoAsignacionPage } from "../features/personas/adultos/pages/AdultoAsignacionPage";
import { InvitationConfirmationPage } from "../features/invitations/InvitationConfirmationPage";
import { ProgresionFormPage } from "../features/personas/progresiones/pages/ProgresionFormPage";
import { ProgresionesPage } from "../features/personas/progresiones/pages/ProgresionesPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { UnidadDetailPage } from "../features/unidades/UnidadDetailPage";
function StructuralPage({
  page,
}: {
  page: "unidad" | "subgrupo" | "miembro" | "adulto";
}) {
  return (
    <Suspense fallback={<p role="status">Cargando formulario…</p>}>
      {page === "unidad" ? (
        <LazyUnidadForm />
      ) : page === "subgrupo" ? (
        <LazySubgrupoForm />
      ) : page === "miembro" ? (
        <LazyMiembroForm />
      ) : (
        <LazyAdultoForm />
      )}
    </Suspense>
  );
}
const LazyUnidadForm = lazy(async () => ({
  default: (await import("../features/unidades/StructuralForms"))
    .UnidadFormPage,
}));
const LazySubgrupoForm = lazy(async () => ({
  default: (await import("../features/unidades/StructuralForms"))
    .SubgrupoFormPage,
}));
const LazyMiembroForm = lazy(async () => ({
  default: (await import("../features/unidades/StructuralForms"))
    .MiembroFormPage,
}));
const LazyAdultoForm = lazy(async () => ({
  default: (await import("../features/unidades/StructuralForms"))
    .AdultoRolFormPage,
}));
import { UnidadesPage } from "../features/unidades/UnidadesPage";

type AppPageProps = {
  navItemId: ShellNavItemId;
  children: ReactNode;
};

function AppPage({ navItemId, children }: AppPageProps) {
  const { user } = useAuth();
  // Verifica si el usuario tiene acceso al navItemId especificado
  const navItem = getNavItemById(navItemId);
  // Si no tiene acceso, redirige a la página de Forbidden
  if (!navItem || !canSeeNavItem(user, navItem)) {
    return <ForbiddenPage />;
  }

  return <AppShell>{children}</AppShell>;
}

/**
 * Shares the application shell for every people route while keeping guardian
 * access limited to a directly authorized beneficiary record.
 */
function PersonasPage() {
  const { user } = useAuth();
  const personasItem = getNavItemById("personas");
  const canManagePersonas = Boolean(
    personasItem && canSeeNavItem(user, personasItem),
  );
  const isDirectBeneficiarioRoute = useMatch(
    "/app/personas/beneficiarios/:beneficiarioId",
  );

  if (!user || (!canManagePersonas && (!user.is_apoderado || !isDirectBeneficiarioRoute))) {
    return <ForbiddenPage />;
  }

  return (
    <AppShell>
      <PersonasLayout showSubnav={canManagePersonas} />
    </AppShell>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/confirm/:token" element={<InvitationConfirmationPage />} />
      <Route path="/sesion-iniciada" element={<Navigate to="/app" replace />} />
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
        path="/app/unidades/nueva"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="unidad" />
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
        path="/app/unidades/:unidadId/editar"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="unidad" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/:unidadId/subgrupos/nuevo"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="subgrupo" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/:unidadId/adultos/nuevo"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="adulto" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/:unidadId/subgrupos/:subgrupoId/miembros/nuevo"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="miembro" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/subgrupos/:subgrupoId/editar"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="subgrupo" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/miembros/:miembroId/reasignar"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="miembro" />
            </AppPage>
          </RequireAuth>
        }
      />
      <Route
        path="/app/unidades/adultos/:asignacionId/editar"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <StructuralPage page="adulto" />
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
        path="/app/personas"
        element={
          <RequireAuth>
            <PersonasPage />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="beneficiarios" replace />} />
        <Route
          path="beneficiarios/:beneficiarioId"
          element={<BeneficiarioDetailPage />}
        />
        <Route path="adultos" element={<AdultosPage />} />
        <Route path="adultos/nuevo" element={<AdultoAltaPage />} />
        <Route
          path="adultos/nuevo-dirigente"
          element={<Navigate to="/app/personas/adultos/nuevo" replace />}
        />
        <Route
          path="adultos/nuevo-guiadora"
          element={<Navigate to="/app/personas/adultos/nuevo" replace />}
        />
        <Route path="adultos/:adultoId" element={<AdultoDetailPage />} />
        <Route path="adultos/:adultoId/editar" element={<AdultoEdicionPage />} />
        <Route
          path="adultos/:adultoId/certificado"
          element={<CertificadoFormPage />}
        />
        <Route
          path="adultos/:adultoId/asignaciones/nueva"
          element={<AdultoAsignacionPage />}
        />
        <Route path="beneficiarios" element={<BeneficiariosPage />} />
        <Route path="beneficiarios/nuevo" element={<NuevoBeneficiarioPage />} />
        <Route
          path="beneficiarios/nuevo/apoderado-existente"
          element={<NuevoBeneficiarioPage defaultGuardianMode="existente" />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/editar"
          element={<BeneficiarioFormPage />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/asignacion"
          element={<AsignacionFormPage />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/progresiones"
          element={<ProgresionesPage />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/progresiones/nuevo"
          element={<ProgresionFormPage />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/progresiones/:progresionId/editar"
          element={<ProgresionFormPage />}
        />
        <Route path="apoderados" element={<ApoderadosPage />} />
        <Route path="apoderados/nuevo" element={<ApoderadoAltaPage />} />
        <Route
          path="apoderados/:apoderadoId"
          element={<ApoderadoDetailPage />}
        />
        <Route
          path="apoderados/:apoderadoId/beneficiarios"
          element={<ApoderadoBeneficiariosManagerPage />}
        />
        <Route
          path="apoderados/:apoderadoId/editar"
          element={<ApoderadoFormPage />}
        />
        <Route
          path="beneficiarios/:beneficiarioId/apoderados/nuevo"
          element={<ApoderadoAltaPage />}
        />
        <Route path=":personaId" element={<PersonaDetailPage />} />
        <Route path=":personaId/editar" element={<PersonaFormPage />} />
      </Route>
      <Route
        path="/app/unidades"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <UnidadesPage />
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
      <Route path="/app/perfil/cambiar-contrasena" element={<RequireAuth><AppPage navItemId="perfil"><ChangePasswordPage /></AppPage></RequireAuth>} />
      <Route
        path="/app/unidades/:unidadId"
        element={
          <RequireAuth>
            <AppPage navItemId="unidades">
              <UnidadDetailPage />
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
    </Routes>
  );
}

export default App;
