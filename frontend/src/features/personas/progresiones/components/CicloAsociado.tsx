import { FiClock } from "react-icons/fi";

import type { CicloResumen } from "../../../../api/personasApi";
import type { CicloTrabajo } from "../../../../api/unidadesApi";
import styles from "./CicloAsociado.module.css";

type Cycle = Pick<CicloResumen, "enfasis" | "fecha_inicio" | "fecha_termino">;
type CycleVariant = "compact" | "notice";
type CicloAsociadoProps =
  | { ciclo: Cycle | CicloTrabajo; variant?: CycleVariant }
  | { ciclo?: never; variant: "no-cycle" };

function cycleLabel(ciclo: Cycle) {
  return ciclo.enfasis.trim() || `Ciclo iniciado el ${formatDate(ciclo.fecha_inicio)}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", { dateStyle: "medium" }).format(
    new Date(`${value}T00:00:00`),
  );
}

export function CicloAsociado(props: CicloAsociadoProps) {
  if (props.variant === "no-cycle") {
    return (
      <p className={`${styles.cycle} ${styles.notice}`}>
        <FiClock aria-hidden="true" />
        <span>
          <strong>Sin ciclo asociado:</strong>
          <small>La unidad no tiene un ciclo activo. Este avance se registrará sin asociación a ciclo.</small>
        </span>
      </p>
    );
  }

  const { ciclo } = props;
  const variant = props.variant ?? "compact";
  const prefix = variant === "notice" ? "Ciclo activo" : "Ciclo";
  return (
    <p className={`${styles.cycle} ${styles[variant]}`}>
      <FiClock aria-hidden="true" />
      <span>
        <strong>{prefix}:</strong> {cycleLabel(ciclo)}
        {variant === "notice" ? (
          <small>Este avance se asociará automáticamente a este ciclo al guardar.</small>
        ) : null}
      </span>
    </p>
  );
}
