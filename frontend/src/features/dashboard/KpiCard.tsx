import { useId, type ReactNode } from "react";

import styles from "./DashboardWidgets.module.css";

type KpiCardProps = {
  label: string;
  value: number | string;
  detail: string;
  icon: ReactNode;
  tone?: "primary" | "success" | "warning" | "info";
  progress?: number;
};

export function KpiCard({
  label,
  value,
  detail,
  icon,
  tone = "primary",
  progress,
}: KpiCardProps) {
  const titleId = useId();
  const normalizedProgress =
    typeof progress === "number" && Number.isFinite(progress)
      ? Math.max(0, Math.min(100, progress))
      : null;

  return (
    <article
      className={`home-card kpi-card ${styles.card} ${tone === "primary" ? "" : styles[tone]}`}
      aria-labelledby={titleId}
    >
      <header className={styles.header}>
        <span id={titleId} className={`kpi-card__label ${styles.label}`}>{label}</span>
        <span className={styles.icon} aria-hidden="true">{icon}</span>
      </header>
      <strong className={`kpi-card__value ${styles.value}`}>{value}</strong>
      <p className={styles.detail}>{detail}</p>
      {normalizedProgress !== null && (
        <div
          className={`kpi-card__progress ${styles.progress}`}
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={normalizedProgress}
        >
          <span style={{ width: `${normalizedProgress}%` }} />
        </div>
      )}
    </article>
  );
}
