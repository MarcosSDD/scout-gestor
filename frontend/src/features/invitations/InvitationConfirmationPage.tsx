import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { z } from "zod";

import { toApiError } from "../../api/errors";
import loginStyles from "../auth/LoginPage.module.css";
import { useInvitationConfirmationQuery, useUpdateInvitationPasswordMutation } from "./useInvitationQueries";
import styles from "./InvitationConfirmationPage.module.css";

const passwordSchema = z.object({
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres."),
  password_confirmation: z.string().min(1, "Confirma tu contraseña."),
}).refine((value) => value.password === value.password_confirmation, {
  path: ["password_confirmation"],
  message: "Las contraseñas no coinciden.",
});

type PasswordForm = z.infer<typeof passwordSchema>;

function FieldError({ message }: { message?: string }) {
  return message ? <p className={styles.error} role="alert">{message}</p> : null;
}

/** Public one-time invitation flow. It never persists the invitation token. */
export function InvitationConfirmationPage() {
  const { token = "" } = useParams();
  const [done, setDone] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const confirmation = useInvitationConfirmationQuery(token);
  const passwordMutation = useUpdateInvitationPasswordMutation(token);
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "", password_confirmation: "" },
  });

  const invalidToken = !token;
  const invitationIsValid = Boolean(confirmation.data?.data?.valid);
  const confirmationError = confirmation.error
    ? toApiError(confirmation.error).error.message
    : "";

  async function submit(values: PasswordForm) {
    if (!token || passwordMutation.isPending) return;
    setSubmitError("");
    try {
      await passwordMutation.mutateAsync(values);
      form.reset();
      setDone(true);
    } catch (error) {
      const apiError = toApiError(error);
      const details = apiError.error.details;
      const passwordError = details && typeof details === "object" && !Array.isArray(details)
        ? (details as Record<string, unknown>).password
        : undefined;
      const confirmationError = details && typeof details === "object" && !Array.isArray(details)
        ? (details as Record<string, unknown>).password_confirmation
        : undefined;
      if (passwordError) form.setError("password", { type: "server", message: String(Array.isArray(passwordError) ? passwordError[0] : passwordError) });
      if (confirmationError) form.setError("password_confirmation", { type: "server", message: String(Array.isArray(confirmationError) ? confirmationError[0] : confirmationError) });
      setSubmitError(apiError.error.message);
    }
  }

  return (
    <main className={loginStyles.page} aria-label="Confirmación de cuenta">
      <section className={loginStyles.cover} aria-label="Gestión scout">
        <Link className={loginStyles.brand} to="/login">
          <img className={loginStyles.brandLogo} src="/images/scout.png" alt="" />
          <span className={loginStyles.brandName}>Grupo Guías y Scouts We Lemu</span>
        </Link>
        <div className={loginStyles.coverCopy}>
          <p className={loginStyles.eyebrow}>Gestión scout</p>
          <p className={loginStyles.coverTitle}>Jugamos en equipo, también en la información.</p>
          <p className={loginStyles.coverText}>Personas, unidades y alertas, We Lemu siempre conectados.</p>
        </div>
      </section>

      <section className={loginStyles.card} aria-labelledby="invitation-title">
        <header className={loginStyles.cardHeader}>
          <p className={loginStyles.cardEyebrow}>Bienvenida</p>
          <h1 id="invitation-title" className={loginStyles.title}>Activa tu cuenta</h1>
          <p className={loginStyles.subtitle}>Crea una contraseña para confirmar tu acceso a SCOUTS-GESTOR.</p>
        </header>

        {invalidToken ? <p className={styles.error} role="alert">El enlace de invitación no es válido.</p> : null}
        {!invalidToken && confirmation.isLoading ? <p role="status">Verificando tu invitación…</p> : null}
        {!invalidToken && !confirmation.isLoading && confirmationError ? <p className={styles.error} role="alert">{confirmationError}</p> : null}

        {!invalidToken && !confirmation.isLoading && invitationIsValid && !done ? (
          <form className={styles.form} noValidate onSubmit={form.handleSubmit(submit)}>
            <p className={styles.introduction}>Tu invitación es válida. Define una contraseña para completar la activación.</p>
            <div className={styles.field}>
              <label htmlFor="invitation-password">Contraseña</label>
              <input
                id="invitation-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(form.formState.errors.password)}
                aria-describedby={form.formState.errors.password ? "invitation-password-error" : undefined}
                {...form.register("password")}
              />
              <FieldError message={form.formState.errors.password?.message} />
            </div>
            <div className={styles.field}>
              <label htmlFor="invitation-confirmation">Confirmar contraseña</label>
              <input
                id="invitation-confirmation"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(form.formState.errors.password_confirmation)}
                aria-describedby={form.formState.errors.password_confirmation ? "invitation-confirmation-error" : undefined}
                {...form.register("password_confirmation")}
              />
              <FieldError message={form.formState.errors.password_confirmation?.message} />
            </div>
            {submitError ? <p className={styles.error} role="alert">{submitError}</p> : null}
            <button className={styles.button} type="submit" disabled={passwordMutation.isPending}>
              {passwordMutation.isPending ? "Guardando…" : "Confirmar cuenta"}
            </button>
          </form>
        ) : null}

        {done ? (
          <div className={styles.completed} role="status">
            <p>Tu cuenta fue confirmada. Ya puedes iniciar sesión.</p>
            <Link className={styles.loginLink} to="/login">Ir al inicio de sesión</Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
