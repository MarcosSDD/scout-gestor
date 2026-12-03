import { useId, type ReactNode } from "react";
import { FiChevronDown, FiUserPlus } from "react-icons/fi";

import { BackLink } from "../../../../shared/ui/BackLink";
import styles from "../styles/RelationshipForms.module.css";

export function AccordionSection({
  title,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  const headingId = useId();
  return (
    <section className={styles.accordionSection}>
      <h2 id={headingId} className={styles.accordionHeading}>
        <button
          type="button"
          className={styles.accordionToggle}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className={styles.accordionTitle}>
            {icon}
            {title}
          </span>
          <FiChevronDown
            className={styles.accordionChevron}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div
        id={panelId}
        className={styles.accordionPanel}
        role="region"
        aria-labelledby={headingId}
        hidden={!isOpen}
      >
        {children}
      </div>
    </section>
  );
}

export function RelationshipFormPage({
  title,
  children,
  returnTo,
  intro,
}: {
  title: string;
  children: ReactNode;
  returnTo: string;
  intro?: string;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <BackLink to={returnTo} />
      <article className="home-card">
        <header className={styles.header}>
          <span className={styles.headerIcon} aria-hidden="true">
            <FiUserPlus />
          </span>
          <div>
            <h1 id="form-title" className={styles.title}>
              {title}
            </h1>
            <p className={styles.intro}>
              {intro ??
                "Registra un apoderado y las relaciones con sus beneficiarios. Los resultados solo muestran nombres."}
            </p>
          </div>
        </header>
        {children}
      </article>
    </section>
  );
}
