import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import type { ApiError } from "../../../api/types";
import { LoginForm } from "../components/LoginForm";
import type { LoginCredentials } from "../authTypes";
import { useAuth } from "../hooks/useAuth";
import styles from "./LoginPage.module.css";

function loginSuccessMessage(user: {
  persona_nombre_completo?: string | null;
}) {
  const personaNombre = user.persona_nombre_completo?.trim();
  return personaNombre
    ? `Sesión iniciada como ${personaNombre}`
    : "Sesión iniciada correctamente.";
}

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<ApiError | null>(null);

  async function handleLogin(credentials: LoginCredentials) {
    setIsSubmitting(true);
    setLoginError(null);

    try {
      const user = await login(credentials);
      toast.success(loginSuccessMessage(user));
      navigate("/app");
    } catch (error) {
      const apiError = error as ApiError;
      setLoginError(apiError);
      toast.error(apiError.error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page} aria-label="Inicio de sesión">
      <section className={styles.cover} aria-label="Bienvenida">
        <a className={styles.brand} href="/login">
          <img className={styles.brandLogo} src="/images/scout.jpg" alt="" />
          <span className={styles.brandName}>Grupo Guías y Scouts We Lemu</span>
        </a>

        <div className={styles.coverCopy}>
          <p className={styles.eyebrow}>Gestión scout</p>
          <p className={styles.coverTitle}>
            Jugamos en equipo, también en la información.
          </p>
          <p className={styles.coverText}>
            Personas, unidades y alertas, We Lemu siempre conectados.
          </p>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="login-title">
        <header className={styles.cardHeader}>
          <p className={styles.cardEyebrow}>Bienvenido</p>
          <h1 id="login-title" className={styles.title}>
            Ingresa a tu cuenta
          </h1>
          <p className={styles.subtitle}>
            Usa tu correo y contraseña para continuar.
          </p>
        </header>

        <LoginForm
          onSubmit={handleLogin}
          isSubmitting={isSubmitting}
          error={loginError}
        />
      </section>
    </main>
  );
}
