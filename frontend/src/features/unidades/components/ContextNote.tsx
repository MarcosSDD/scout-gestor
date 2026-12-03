import type { ReactNode } from "react";

import styles from "./StructuralForm.module.css";

export function ContextNote({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.contextNote} role="note">
      <span className={styles.contextNoteIcon} aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
    </div>
  );
}
