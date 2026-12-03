import { getApiErrorKind } from "../../api/errors";
import type { ApiError } from "../../api/types";

type DetailStateProps = {
  title: string;
  isLoading: boolean;
  error: ApiError | null;
  onRetry: () => void;
};

/** Shared loading and failure states for detail pages; headers remain page-owned. */
export function DetailState({
  title,
  isLoading,
  error,
  onRetry,
}: DetailStateProps) {
  if (isLoading)
    return (
      <article className="home-card detail-state" role="status">
        Cargando ficha…
      </article>
    );
  if (!error) return null;
  const kind = getApiErrorKind(error);
  const heading =
    kind === "unauthorized"
      ? "Sesión no autorizada"
      : kind === "forbidden"
        ? "Acceso denegado"
        : kind === "not-found"
          ? "Ficha no encontrada"
          : `No fue posible cargar ${title.toLocaleLowerCase()}`;
  const message =
    kind === "unauthorized"
      ? "Tu sesión ya no permite acceder a esta información. Inicia sesión nuevamente."
      : kind === "forbidden"
        ? "El backend no permite ver esta información."
        : kind === "not-found"
          ? "La ficha no existe o ya no está disponible."
          : error.error.message;
  return (
    <article className="home-card detail-state" role="alert">
      <h1>{heading}</h1>
      <p>{message}</p>
      {kind === "other" ? (
        <button
          className="primary-button dashboard-retry-button"
          type="button"
          onClick={onRetry}
        >
          Reintentar
        </button>
      ) : null}
    </article>
  );
}
