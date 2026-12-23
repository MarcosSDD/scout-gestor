import HeartIcon from "@heroicons/react/24/outline/HeartIcon";
import { useId } from "react";

import type { MedicalCoverage } from "../../api/dashboardApi";
import styles from "./MedicalCoverageCard.module.css";

const percentageFormat = new Intl.NumberFormat("es-CL", {
  maximumFractionDigits: 2,
});

export function MedicalCoverageCard({ coverage }: { coverage: MedicalCoverage }) {
  const titleId = useId();
  const unitId = useId();
  const empty = coverage.total_beneficiarios_activos === 0;
  const complete = !empty && coverage.beneficiarios_sin_ficha === 0;
  const percentage = Math.max(0, Math.min(100, coverage.porcentaje));
  const formattedPercentage = `${percentageFormat.format(percentage)} %`;

  return (
    <article
      className={`home-card kpi-card ${styles.card}`}
      aria-labelledby={`${titleId} ${unitId}`}
    >
      <header className={styles.header}>
        <span id={titleId} className={`kpi-card__label ${styles.title}`}>
          Fichas médicas
        </span>
        <span className={styles.icon} aria-hidden="true">
          <HeartIcon />
        </span>
      </header>
      <p id={unitId} className={styles.unit}>Unidad: {coverage.unidad.nombre}</p>
      <strong className="kpi-card__value">{empty ? "—" : formattedPercentage}</strong>
      <p>
        {empty
          ? "Sin beneficiarios activos"
          : `${coverage.beneficiarios_con_ficha} de ${coverage.total_beneficiarios_activos} beneficiarios con ficha`}
      </p>
      {!empty && (
        <>
          <div
            className={`kpi-card__progress ${styles.progress}`}
            role="progressbar"
            aria-label={`Cobertura de fichas médicas de ${coverage.unidad.nombre}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentage}
            aria-valuetext={`${formattedPercentage}; ${coverage.beneficiarios_con_ficha} de ${coverage.total_beneficiarios_activos} beneficiarios con ficha`}
          >
            <span style={{ width: `${percentage}%` }} />
          </div>
          <p className={styles.status}>
            <span className={styles.statusDot} aria-hidden="true" />
            {complete
              ? "Todos los beneficiarios tienen ficha"
              : `${coverage.beneficiarios_sin_ficha} ${coverage.beneficiarios_sin_ficha === 1 ? "pendiente" : "pendientes"}`}
          </p>
        </>
      )}
      <p className={styles.note}>Considera fichas creadas, no archivadas.</p>
    </article>
  );
}
