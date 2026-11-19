import type { ReactNode } from "react";

import styles from "./SectionHeader.module.css";

type Props = {
  id: string;
  title: string;
  icon: ReactNode;
};

/** Shared heading for information sections in detail pages. */
export function SectionHeader({ id, title, icon }: Props) {
  return (
    <header className={styles.header}>
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <h2 id={id}>{title}</h2>
    </header>
  );
}
