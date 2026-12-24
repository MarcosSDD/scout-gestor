import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { toApiError } from "../../api/errors";
import loginStyles from "../auth/pages/LoginPage.module.css";
import {
  NewPasswordForm,
  type NewPasswordValues,
} from "../auth/components/NewPasswordForm";
import {
  useInvitationConfirmationQuery,
  useUpdateInvitationPasswordMutation,
} from "./useInvitationQueries";
import styles from "./InvitationConfirmationPage.module.css";

const unavailableLinkMessage =
  "Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado.";

/** Public one-time invitation flow. It never persists the invitation token. */
export function InvitationConfirmationPage() {
  const { token = "" } = useParams();
  const [done, setDone] = useState(false);
  const confirmation = useInvitationConfirmationQuery(token);
  const passwordMutation = useUpdateInvitationPasswordMutation(token);

  const invalidToken = !token;
  const invitationIsValid = Boolean(confirmation.data?.data?.valid);
  const confirmationError = confirmation.error
    ? toApiError(confirmation.error).error.message
    : "";

  async function submit(values: NewPasswordValues) {
    if (!token || passwordMutation.isPending) return;
    await passwordMutation.mutateAsync(values);
    setDone(true);
  }

  return (
    <main className={loginStyles.page} aria-label="Confirmación de cuenta">
      <section className={loginStyles.cover} aria-label="Gestión scout">
        <Link className={loginStyles.brand} to="/login">
          <img
            className={loginStyles.brandLogo}
            src="/images/scout.jpg"
            alt=""
          />
          <span className={loginStyles.brandName}>
            Grupo Guías y Scouts We Lemu
          </span>
        </Link>
        <div className={loginStyles.coverCopy}>
          <p className={loginStyles.eyebrow}>Gestión scout</p>
          <p className={loginStyles.coverTitle}>
            Jugamos en equipo, también en la información.
          </p>
          <p className={loginStyles.coverText}>
            Personas, unidades y alertas, We Lemu siempre conectados.
          </p>
        </div>
      </section>

      <section className={loginStyles.card} aria-labelledby="invitation-title">
        <header className={loginStyles.cardHeader}>
          <p className={loginStyles.cardEyebrow}>Bienvenida</p>
          <h1 id="invitation-title" className={loginStyles.title}>
            Activa tu cuenta
          </h1>
          <p className={loginStyles.subtitle}>
            Crea una contraseña para confirmar tu acceso a SCOUTS-GESTOR.
          </p>
        </header>

        {invalidToken ? (
          <p className={styles.error} role="alert">
            {unavailableLinkMessage}
          </p>
        ) : null}
        {!invalidToken && confirmation.isLoading ? (
          <p role="status">Verificando tu invitación…</p>
        ) : null}
        {!invalidToken && !confirmation.isLoading && confirmationError ? (
          <p className={styles.error} role="alert">
            {unavailableLinkMessage}
          </p>
        ) : null}

        {!invalidToken &&
        !confirmation.isLoading &&
        !confirmationError &&
        invitationIsValid &&
        !done ? (
          <>
            <p className={styles.introduction}>
              Tu invitación es válida. Define una contraseña para completar la
              activación.
            </p>
            <NewPasswordForm
              onSubmit={submit}
              isPending={passwordMutation.isPending}
              buttonLabel={
                passwordMutation.isPending ? "Guardando…" : "Confirmar cuenta"
              }
            />
          </>
        ) : null}

        {done ? (
          <div className={styles.completed} role="status">
            <p>Tu cuenta fue confirmada. Ya puedes iniciar sesión.</p>
            <Link className={styles.loginLink} to="/login">
              Ir al inicio de sesión
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
