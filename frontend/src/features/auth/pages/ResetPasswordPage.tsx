import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { checkPasswordResetToken } from "../../../api/authApi";
import loginStyles from "./LoginPage.module.css";
import {
  NewPasswordForm,
  type NewPasswordValues,
} from "../components/NewPasswordForm";
import styles from "./PasswordResetPage.module.css";
import { useResetPasswordMutation } from "../hooks/usePasswordResetMutations";

function resetTokenFromHash() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

const unavailableLinkMessage =
  "Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado.";

export function ResetPasswordPage() {
  // Defer clearing the fragment to an effect. Mutating location in a state
  // initializer loses the token during React StrictMode's development render.
  const [token] = useState(resetTokenFromHash);
  const [done, setDone] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<
    "checking" | "valid" | "invalid"
  >(token ? "checking" : "invalid");
  const mutation = useResetPasswordMutation();

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
    }

    if (!token) return;

    let active = true;
    void checkPasswordResetToken(token)
      .then((response) => {
        if (active) setTokenStatus(response.data?.valid ? "valid" : "invalid");
      })
      .catch(() => {
        if (active) setTokenStatus("invalid");
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function submit(values: NewPasswordValues) {
    await mutation.mutateAsync({ token, ...values });
    setDone(true);
  }

  return (
    <main
      className={loginStyles.page}
      aria-label="Restablecimiento de contraseña"
    >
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
        aria-labelledby="reset-password-title"
      >
        <header className={loginStyles.cardHeader}>
          <p className={loginStyles.cardEyebrow}>Acceso</p>
          <h1 id="reset-password-title" className={loginStyles.title}>
            Crea una nueva contraseña
          </h1>
          <p className={loginStyles.subtitle}>
            Elige una contraseña segura para volver a ingresar.
          </p>
        </header>
        {tokenStatus === "checking" ? (
          <p role="status">Verificando el enlace…</p>
        ) : null}
        {tokenStatus === "invalid" ? (
          <div className={styles.completed} role="alert">
            <p>{unavailableLinkMessage}</p>
            <Link className={styles.loginLink} to="/forgot-password">
              Solicitar un nuevo correo
            </Link>
          </div>
        ) : null}
        {tokenStatus === "valid" && !done ? (
          <NewPasswordForm
            onSubmit={submit}
            isPending={mutation.isPending}
            buttonLabel={
              mutation.isPending ? "Guardando…" : "Restablecer contraseña"
            }
          />
        ) : null}
        {done ? (
          <div className={styles.completed} role="status">
            <p>Tu contraseña fue restablecida. Ya puedes iniciar sesión.</p>
            <Link className={styles.loginLink} to="/login">
              Ir al inicio de sesión
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
