import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";

import { toApiError } from "../../../api/errors";
import loginStyles from "./LoginPage.module.css";
import styles from "./PasswordResetPage.module.css";
import { useForgotPasswordMutation } from "../hooks/usePasswordResetMutations";

const emailSchema = z.object({
  email: z.email("Ingresa un correo electrónico válido."),
});
type EmailValues = z.infer<typeof emailSchema>;

export function ForgotPasswordPage() {
  const mutation = useForgotPasswordMutation();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const form = useForm<EmailValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: "" },
  });

  async function submit({ email }: EmailValues) {
    setError("");
    try {
      await mutation.mutateAsync(email.trim());
      setDone(true);
    } catch (submissionError) {
      setError(toApiError(submissionError).error.message);
    }
  }

  return (
    <main className={loginStyles.page} aria-label="Recuperación de contraseña">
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
      <section
        className={loginStyles.card}
        aria-labelledby="forgot-password-title"
      >
        <header className={loginStyles.cardHeader}>
          <p className={loginStyles.cardEyebrow}>Acceso</p>
          <h1 id="forgot-password-title" className={loginStyles.title}>
            Recupera tu contraseña
          </h1>
          <p className={loginStyles.subtitle}>
            Ingresa tu correo y te enviaremos instrucciones si existe una cuenta
            asociada.
          </p>
        </header>
        {done ? (
          <div className={styles.completed} role="status">
            <p>
              Si existe una cuenta asociada a este correo, recibirás
              instrucciones para restablecer tu contraseña.
            </p>
            <Link className={styles.loginLink} to="/login">
              Volver al inicio de sesión
            </Link>
          </div>
        ) : (
          <form
            className={styles.form}
            noValidate
            onSubmit={form.handleSubmit(submit)}
          >
            <div className={styles.field}>
              <label className={styles.label} htmlFor="forgot-password-email">
                Correo electrónico
              </label>
              <input
                className={styles.input}
                id="forgot-password-email"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(form.formState.errors.email)}
                aria-describedby={
                  form.formState.errors.email
                    ? "forgot-password-email-error"
                    : undefined
                }
                {...form.register("email")}
              />
              {form.formState.errors.email ? (
                <p
                  id="forgot-password-email-error"
                  className={styles.error}
                  role="alert"
                >
                  {form.formState.errors.email.message}
                </p>
              ) : null}
            </div>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            <button
              className={styles.submit}
              type="submit"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Enviando…" : "Enviar instrucciones"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
