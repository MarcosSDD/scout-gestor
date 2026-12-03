import type { ApiError } from "../../api/types";
import {
  ResourceStateCard,
  type ResourceStateCopy,
} from "../../shared/ui/ResourceStateCard";

const grupoErrorCopy: Record<"unauthorized" | "not-found" | "forbidden", ResourceStateCopy> = {
  unauthorized: {
    title: "Sesión no autorizada",
    message: "Tu sesión ya no permite acceder a esta información. Inicia sesión nuevamente.",
  },
  "not-found": {
    title: "Grupo no encontrado",
    message: "El grupo no existe o ya no esta disponible para tu perfil.",
  },
  forbidden: {
    title: "Acceso denegado",
    message: "El backend no permite ver este grupo.",
  },
};

type GrupoStateCardProps = {
  title: string;
  message: string;
  error?: ApiError | null;
  onRetry?: () => void;
};

export function GrupoStateCard({
  title,
  message,
  error,
  onRetry,
}: GrupoStateCardProps) {
  return (
    <ResourceStateCard
      eyebrow="Grupos"
      title={title}
      message={message}
      error={error}
      errorCopy={grupoErrorCopy}
      onRetry={onRetry}
    />
  );
}
