import type { ReactNode } from "react";

import { useUnsavedChanges } from "../../../shared/forms/useUnsavedChanges";
import { ConfirmingBackLink } from "./ConfirmingBackLink";
import styles from "./StructuralForm.module.css";

export function StructuralFormPage({
  title,
  dirty,
  backTo,
  icon,
  children,
}: {
  title: string;
  dirty?: boolean;
  backTo?: string;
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
        <ConfirmingBackLink dirty={Boolean(dirty)} to={backTo} />
      </section>
    </>
  );
}
