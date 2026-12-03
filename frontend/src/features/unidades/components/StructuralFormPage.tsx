import type { ReactNode } from "react";

import { useUnsavedChanges } from "../../../shared/forms/useUnsavedChanges";
import { ConfirmingBackLink } from "./ConfirmingBackLink";
import styles from "./StructuralForm.module.css";

export function StructuralFormPage({
  title,
  dirty,
  icon,
  children,
}: {
  title: string;
  dirty?: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  const unsavedChangesDialog = useUnsavedChanges(Boolean(dirty));
  return (
    <>
      {unsavedChangesDialog}
      <section
        className="home-feed form-page"
        aria-labelledby="structural-title"
      >
        <ConfirmingBackLink dirty={Boolean(dirty)} />
        <article className="home-card">
          <header className={styles.formHeader}>
            <span className={styles.formHeaderIcon} aria-hidden="true">
              {icon}
            </span>
            <h1 id="structural-title" className={styles.formHeaderTitle}>
              {title}
            </h1>
          </header>
          {children}
        </article>
      </section>
    </>
  );
}
