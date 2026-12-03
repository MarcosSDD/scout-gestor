import type { ReactNode } from "react";

import styles from "./StructuralForm.module.css";

export function SectionLabel({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <p className={styles.formSectionLabel}>
      <span className={styles.formLegendIcon} aria-hidden="true">
        {icon}
      </span>
      <span>{children}</span>
    </p>
  );
}
