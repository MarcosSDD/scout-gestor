import type { ReactNode } from "react";

import styles from "./CheckboxPillboxGroup.module.css";

export type CheckboxPillboxOption = {
  value: string;
  label: ReactNode;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
};

type CheckboxPillboxGroupProps = {
  name: string;
  legend: string;
  options: CheckboxPillboxOption[];
  error?: string;
};

/** A compact, keyboard-accessible group of independently selectable options. */
export function CheckboxPillboxGroup({
  name,
  legend,
  options,
  error,
}: CheckboxPillboxGroupProps) {
  const errorId = error ? `${name}-error` : undefined;

  return (
    <fieldset className={styles.root} aria-describedby={errorId}>
      <legend>{legend}</legend>
      <div className={styles.options}>
        {options.map((option) => {
          const inputId = `${name}-${option.value}`;
          const descriptionId = option.description
            ? `${inputId}-description`
            : undefined;
          const describedBy = [descriptionId, errorId]
            .filter(Boolean)
            .join(" ") || undefined;

          return (
            <div className={styles.option} key={option.value}>
              <label
                className={`${styles.pill}${option.checked ? ` ${styles.selected}` : ""}`}
                htmlFor={inputId}
              >
                <input
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(error) || undefined}
                  checked={option.checked}
                  className={styles.input}
                  disabled={option.disabled}
                  id={inputId}
                  name={name}
                  onChange={option.onChange}
                  type="checkbox"
                />
                <span className={styles.content}>
                  <span aria-hidden="true" className={styles.check}>✓</span>
                  <span className={styles.span_select}>{option.label}</span>
                </span>
              </label>
              {option.description ? (
                <span className={styles.srOnly} id={descriptionId}>
                  {option.description}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {error ? (
        <p className="form-control__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
