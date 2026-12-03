import { useCallback, useId, useState } from "react";
import { AsyncPaginate } from "react-select-async-paginate";
import type { GroupBase, OptionsOrGroups } from "react-select";
import styles from "./AsyncOptionSelect.module.css";

export type AsyncOption = { value: number; label: string };

type Props = {
  name: string;
  label: string;
  value: number | null;
  onChange: (id: number, option?: AsyncOption) => void;
  loadPage: (search: string, page: number) => Promise<{
    options: AsyncOption[];
    hasMore: boolean;
  }>;
  initialOption?: AsyncOption | null;
  cacheKey?: string | number;
  error?: string;
  hint?: string;
  disabled?: boolean;
  placeholder?: string;
};

export function AsyncOptionSelect({
  name,
  label,
  value,
  onChange,
  loadPage,
  initialOption = null,
  cacheKey,
  error,
  hint,
  disabled = false,
  placeholder = "Buscar o seleccionar…",
}: Props) {
  const inputId = useId();
  const [selected, setSelected] = useState<AsyncOption | null>(initialOption);
  const [loadError, setLoadError] = useState(false);
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = hint ? `${inputId}-hint` : undefined;

  const loadOptions = useCallback(
    async (
      search: string,
      _loadedOptions: OptionsOrGroups<AsyncOption, GroupBase<AsyncOption>>,
      additional?: { page: number },
    ) => {
      try {
        setLoadError(false);
        const page = additional?.page ?? 1;
        const result = await loadPage(search, page);
        return {
          options: result.options,
          hasMore: result.hasMore,
          additional: { page: page + 1 },
        };
      } catch {
        setLoadError(true);
        return { options: [], hasMore: false, additional: { page: 1 } };
      }
    },
    [loadPage],
  );

  const currentValue = selected?.value === value ? selected : null;

  return (
    <div className={`form-control ${styles.root}`} id={`${name}-field`}>
      <label htmlFor={inputId}>{label}</label>
      <AsyncPaginate<AsyncOption, GroupBase<AsyncOption>, { page: number }>
        inputId={inputId}
        name={name}
        value={currentValue}
        loadOptions={loadOptions}
        additional={{ page: 1 }}
        cacheUniqs={[cacheKey]}
        debounceTimeout={300}
        isSearchable
        isClearable={false}
        isDisabled={disabled}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-errormessage={errorId}
        onChange={(option) => {
          if (!option) return;
          setSelected(option);
          onChange(option.value, option);
        }}
        noOptionsMessage={() => "Sin coincidencias."}
        loadingMessage={() => "Cargando opciones…"}
        classNamePrefix="async-option-select"
        menuPortalTarget={document.body}
        menuPosition="fixed"
      />
      {hint ? <small id={hintId}>{hint}</small> : null}
      {error ? (
        <p id={errorId} className="form-control__error" role="alert">
          {error}
        </p>
      ) : null}
      {loadError ? (
        <p className="form-control__error" role="alert">
          No fue posible cargar las opciones. Intenta nuevamente.
        </p>
      ) : null}
    </div>
  );
}
