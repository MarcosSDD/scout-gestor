import { getApiErrorKind, type ApiErrorKind } from "../../api/errors";
import type { ApiError } from "../../api/types";

export type ResourceStateCopy = {
  title: string;
  message: string;
};

type ResourceStateCardProps = ResourceStateCopy & {
  eyebrow: string;
  error?: ApiError | null;
  errorCopy?: Partial<Record<Exclude<ApiErrorKind, "other">, ResourceStateCopy>>;
  onRetry?: () => void;
};

export function ResourceStateCard({
  eyebrow,
  title,
  message,
  error,
  errorCopy,
  onRetry,
}: ResourceStateCardProps) {
  const errorKind = getApiErrorKind(error);
  const resolvedCopy = errorKind === "other" ? undefined : errorCopy?.[errorKind];

  return (
    <article
      className="home-card grupos-state-card"
      role={error ? "alert" : "status"}
    >
      <p className="shell-panel-caption">{eyebrow}</p>
      <h1>{resolvedCopy?.title ?? title}</h1>
      <p>{resolvedCopy?.message ?? message}</p>
      {onRetry && errorKind === "other" ? (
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
