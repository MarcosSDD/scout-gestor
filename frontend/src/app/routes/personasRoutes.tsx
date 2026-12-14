import { Navigate, Route } from "react-router-dom";

import { RequireAuth } from "../../features/auth/guards/RequireAuth";
import { AdultoAltaPage } from "../../features/personas/adultos/pages/AdultoAltaPage";
import { AdultoAsignacionPage } from "../../features/personas/adultos/pages/AdultoAsignacionPage";
import { AdultoDetailPage } from "../../features/personas/adultos/pages/AdultoDetailPage";
import { AdultoEdicionPage } from "../../features/personas/adultos/pages/AdultoEdicionPage";
import { AdultosPage } from "../../features/personas/adultos/pages/AdultosPage";
import { CertificadoFormPage } from "../../features/personas/adultos/pages/CertificadoFormPage";
import { ApoderadoAltaPage } from "../../features/personas/apoderados/pages/ApoderadoAltaPage";
import { ApoderadoBeneficiariosManagerPage } from "../../features/personas/apoderados/pages/ApoderadoBeneficiariosManagerPage";
import { ApoderadoDetailPage } from "../../features/personas/apoderados/pages/ApoderadoDetailPage";
import { ApoderadoFormPage } from "../../features/personas/apoderados/pages/ApoderadoFormPage";
import { ApoderadosPage } from "../../features/personas/apoderados/pages/ApoderadosPage";
import { AsignacionFormPage } from "../../features/personas/beneficiarios/pages/AsignacionFormPage";
import { BeneficiarioDetailPage } from "../../features/personas/beneficiarios/pages/BeneficiarioDetailPage";
import { BeneficiarioFormPage } from "../../features/personas/beneficiarios/pages/BeneficiarioFormPage";
import { BeneficiariosPage } from "../../features/personas/beneficiarios/pages/BeneficiariosPage";
import { NuevoBeneficiarioPage } from "../../features/personas/beneficiarios/pages/NuevoBeneficiarioPage";
import { PersonaDetailPage } from "../../features/personas/pages/PersonaDetailPage";
import { PersonaFormPage } from "../../features/personas/pages/PersonaFormPage";
import { ProgresionFormPage } from "../../features/personas/progresiones/pages/ProgresionFormPage";
import { ProgresionesPage } from "../../features/personas/progresiones/pages/ProgresionesPage";
import { PersonasRouteLayout } from "../layouts/PersonasRouteLayout";
import { LazyFichaMedicaPage, MedicalFormSuspense } from "./medicalFormPage";

export function personasRoutes() {
  return (
    <Route
      path="/app/personas"
      element={
        <RequireAuth>
          <PersonasRouteLayout />
        </RequireAuth>
      }
    >
      <Route index element={<Navigate to="beneficiarios" replace />} />
      <Route
        path="beneficiarios/:beneficiarioId"
        element={<BeneficiarioDetailPage />}
      />
      <Route path="beneficiarios/:beneficiarioId/fichas-medicas/nueva" element={<MedicalFormSuspense><LazyFichaMedicaPage mode="create" /></MedicalFormSuspense>} />
      <Route path="beneficiarios/:beneficiarioId/fichas-medicas/:fichaId" element={<MedicalFormSuspense><LazyFichaMedicaPage mode="view" /></MedicalFormSuspense>} />
      <Route path="beneficiarios/:beneficiarioId/fichas-medicas/:fichaId/editar" element={<MedicalFormSuspense><LazyFichaMedicaPage mode="edit" /></MedicalFormSuspense>} />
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
  );
}
