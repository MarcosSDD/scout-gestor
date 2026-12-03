import type { ReactNode } from "react";
import { toApiError } from "../../../../api/errors";
import { BackLink } from "../../../../shared/ui/BackLink";

export function FormPage({
  title,
  children,
  returnTo = "..",
}: {
  title: string;
  children: ReactNode;
  returnTo?: string;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to={returnTo} />
      <article className="home-card">
        <h1 id="form-title">{title}</h1>
        {children}
      </article>
    </section>
  );
}
export function QueryFormState({
  title,
  isLoading,
  error,
  returnTo = "..",
}: {
  title: string;
  isLoading: boolean;
  error: unknown;
  returnTo?: string;
}) {
  if (isLoading)
    return (
      <FormPage title={title} returnTo={returnTo}>
        <p role="status">Cargando ficha…</p>
      </FormPage>
    );
  if (!error) return null;
  const apiError = toApiError(error);
  const status = apiError.error.status;
  const message =
    status === 403
      ? "El backend no permite editar esta ficha."
      : status === 404
        ? "La ficha no existe o ya no está disponible."
        : apiError.error.message;
  return (
    <FormPage title={title} returnTo={returnTo}>
      <p role="alert">{message}</p>
    </FormPage>
  );
}
