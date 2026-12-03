import { Navigate, Route } from "react-router-dom";

import { ForgotPasswordPage } from "../../features/auth/pages/ForgotPasswordPage";
import { LoginPage } from "../../features/auth/pages/LoginPage";
import { ResetPasswordPage } from "../../features/auth/pages/ResetPasswordPage";
import { InvitationConfirmationPage } from "../../features/invitations/InvitationConfirmationPage";

export function authRoutes() {
  return (
    <>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/confirm/:token" element={<InvitationConfirmationPage />} />
      <Route path="/sesion-iniciada" element={<Navigate to="/app" replace />} />
    </>
  );
}
