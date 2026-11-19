import type { ReactNode } from "react";

import styles from "./DetailFields.module.css";

export type DetailItem = {
  label: string;
  value?: string | number | boolean | null;
  icon?: ReactNode;
};

/** Semantic detail pairs. Pages own section headings and layout around this primitive. */
export function DetailFields({ items }: { items: DetailItem[] }) {
  const visibleItems = items.filter(
    (item) =>
      item.value !== undefined && item.value !== null && item.value !== "",
  );
  return (
    <dl className={styles.list}>
      {visibleItems.map((item) => (
        <div key={item.label} className={styles.row}>
          <dt className={styles.label}>
            {item.icon ? (
              <span className={styles.icon} aria-hidden="true">
                {item.icon}
              </span>
            ) : null}
            {item.label}
          </dt>
          <dd className={styles.value}>
            {typeof item.value === "boolean"
              ? item.value
                ? "Sí"
                : "No"
              : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
