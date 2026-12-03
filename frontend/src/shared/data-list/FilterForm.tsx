import { useId, useRef, useState, type ChangeEventHandler, type FormEvent } from "react";
import { FaAnglesDown, FaAnglesUp } from "react-icons/fa6";

import styles from "./FilterForm.module.css";

export type ListFilter = {
  name: string;
  label: string;
  type?: "search" | "select" | "number";
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  value?: string;
  onChange?: ChangeEventHandler<HTMLSelectElement>;
  disabled?: boolean;
  loading?: boolean;
  emptyOption?: string;
};

type FilterFormProps = {
  label: string;
  filters: ListFilter[];
  params: Record<string, unknown>;
  onSubmit: (formData: FormData) => void;
  title?: string;
  submitLabel?: string;
  className?: string;
};

export function FilterForm({
  label,
  filters,
  params,
  onSubmit,
  title = "Filtros",
  submitLabel = "Aplicar filtros",
  className,
}: FilterFormProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const activeCount = filters.filter(
    (filter) => String(params[filter.name] ?? "").trim() !== "",
  ).length;

  if (filters.length === 0) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
    setIsOpen(false);
    toggleRef.current?.focus();
  }

  return (
    <form
      className={["home-card", styles.card, className].filter(Boolean).join(" ")}
      onSubmit={submit}
      aria-label={label}
    >
      <button
        ref={toggleRef}
        className={styles.toggle}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className={styles.toggleTitle}>{title}</span>
        {activeCount > 0 ? (
          <span className={styles.count}>
            {activeCount} {activeCount === 1 ? "activo" : "activos"}
          </span>
        ) : null}
        <span className={styles.icon} aria-hidden="true">
          {isOpen ? <FaAnglesUp /> : <FaAnglesDown />}
        </span>
      </button>

      <div id={panelId} className={styles.panel} data-open={isOpen}>
        {filters.map((filter) => (
          <label key={filter.name}>
            <span>{filter.label}</span>
            {filter.type === "select" ? (
              <select
                name={filter.name}
                value={filter.value}
                defaultValue={
                  filter.value === undefined
                    ? String(params[filter.name] ?? "")
                    : undefined
                }
                onChange={filter.onChange}
                disabled={filter.disabled || filter.loading}
              >
                <option value="">
                  {filter.loading
                    ? `Cargando ${filter.label.toLowerCase()}…`
                    : (filter.emptyOption ?? "Todos")}
                </option>
                {filter.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={filter.name}
                type={filter.type ?? "search"}
                defaultValue={String(params[filter.name] ?? "")}
                placeholder={
                  filter.placeholder ??
                  (filter.type === "number" ? "Identificador" : "Buscar")
                }
              />
            )}
          </label>
        ))}
        <button className="primary-button" type="submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
