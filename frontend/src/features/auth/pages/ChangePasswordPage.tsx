import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { FiLock, FiShield } from "react-icons/fi";
import { z } from "zod";

import { changePassword } from "../../../api/authApi";
import { toApiError } from "../../../api/errors";
import { BackLink } from "../../../shared/ui/BackLink";
import { FormActions } from "../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../shared/forms/FormField";
import { useAuth } from "../hooks/useAuth";
import styles from "./ChangePasswordPage.module.css";

const schema = z
  .object({
    current_password: z.string().min(1, "Ingresa tu contraseña actual."),
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres."),
    password_confirmation: z.string(),
  })
  .refine((data) => data.password === data.password_confirmation, {
    path: ["password_confirmation"],
    message: "Las contraseñas no coinciden.",
  });
type Values = z.infer<typeof schema>;

export function ChangePasswordPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      current_password: "",
      password: "",
      password_confirmation: "",
    },
  });
  async function submit(values: Values) {
    setError("");
    try {
      await changePassword(values);
      await logout();
      navigate("/login", { replace: true, state: { passwordChanged: true } });
    } catch (submissionError) {
      setError(toApiError(submissionError).error.message);
    }
  }
  return (
    <section
      className={`home-feed form-page ${styles.page}`}
      aria-labelledby="change-password-title"
    >
      <BackLink to="/app/perfil" />
      <article className={`home-card ${styles.card}`}>
        <header className={styles.header}>
          <span className={styles.icon} aria-hidden="true"><FiLock /></span>
          <div>
            <p className="shell-panel-caption">Seguridad de la cuenta</p>
            <h1 id="change-password-title">Cambiar contraseña</h1>
            <p className={styles.intro}>Protege tu acceso con una contraseña nueva y segura.</p>
          </div>
        </header>
        <aside className={styles.notice}>
          <FiShield aria-hidden="true" />
          <span>Por seguridad, cerrarás sesión en todos tus dispositivos al guardar el cambio.</span>
        </aside>
        <form
          className="domain-form"
          noValidate
          onSubmit={form.handleSubmit(submit)}
        >
          <FormErrorSummary errors={[
            ...Object.entries(form.formState.errors).map(([name, item]) => ({ name, message: item.message })),
            ...(error ? [{ message: error }] : []),
          ]} />
          <div className={styles.fields}>
            <FormField label="Contraseña actual" type="password" autoComplete="current-password" error={form.formState.errors.current_password?.message} {...form.register("current_password")} />
            <FormField label="Nueva contraseña" type="password" autoComplete="new-password" hint="Usa al menos 8 caracteres y evita reutilizar tu contraseña actual." error={form.formState.errors.password?.message} {...form.register("password")} />
            <FormField label="Confirmar nueva contraseña" type="password" autoComplete="new-password" error={form.formState.errors.password_confirmation?.message} {...form.register("password_confirmation")} />
          </div>
          <FormActions isSubmitting={form.formState.isSubmitting} submitLabel="Cambiar contraseña" />
        </form>
      </article>
    </section>
  );
}
