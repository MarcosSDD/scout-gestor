import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type { ApiError, PaginatedMeta } from "../../api/types";
import {
  ResourceStateCard,
  type ResourceStateCopy,
} from "../ui/ResourceStateCard";
import { FilterForm, type ListFilter } from "./FilterForm";

export type { ListFilter } from "./FilterForm";

export type ListColumn<T> = { label: string; render: (item: T) => ReactNode };

type DataListPageProps<T extends { id: number }> = {
  eyebrow: string;
  title: string;
  description: string;
  items: T[];
  meta?: PaginatedMeta;
  filters: ListFilter[];
  params: Record<string, unknown>;
  isLoading: boolean;
  isError: boolean;
  error: ApiError | null;
  onRetry: () => void;
  onApplyFilters: (formData: FormData) => void;
  onPageChange: (page: number) => void;
  detailPath?: (item: T) => string;
  heroAction?: ReactNode;
  listClassName?: string;
  stateErrorCopy?: Partial<
    Record<"unauthorized" | "forbidden" | "not-found", ResourceStateCopy>
  >;
} & (
  | { columns: ListColumn<T>[]; renderItem?: undefined }
  | { columns?: never; renderItem: (item: T) => ReactNode }
);

export function DataListPage<T extends { id: number }>(
  props: DataListPageProps<T>,
) {
  const {
    eyebrow,
    title,
    description,
    items,
    meta,
    filters,
    params,
    columns,
    isLoading,
    isError,
    error,
    onRetry,
    onApplyFilters,
    onPageChange,
    detailPath,
    heroAction,
    renderItem,
    listClassName,
    stateErrorCopy,
  } = props;
  const page = typeof params.page === "number" ? params.page : 1;

  if (isLoading)
    return (
      <ResourceStateCard
        eyebrow={eyebrow}
        title={`Cargando ${title.toLowerCase()}...`}
        message="Estamos preparando la informacion disponible para tu perfil."
      />
    );
  if (isError)
    return (
      <ResourceStateCard
        eyebrow={eyebrow}
        title={`No fue posible cargar ${title.toLowerCase()}`}
        message="Intenta nuevamente en unos segundos."
        error={error}
        errorCopy={stateErrorCopy}
        onRetry={onRetry}
      />
    );

  const hasFilters = filters.some((filter) => Boolean(params[filter.name]));
  return (
    <section
      className="home-feed data-list-page"
      aria-labelledby="data-list-title"
    >
      <article className="home-card home-card--hero grupos-hero-card">
        <div>
          <p className="shell-panel-caption">{eyebrow}</p>
          <h1 id="data-list-title">{title}</h1>
          <p>{description}</p>
        </div>
        <div className="data-list-hero-actions">
          <span className="dashboard-status-badge">
            {meta?.count ?? items.length} registros
          </span>
          {heroAction}
        </div>
      </article>
      <FilterForm
        label={`Filtros de ${title.toLowerCase()}`}
        filters={filters}
        params={params}
        onSubmit={onApplyFilters}
      />
      {items.length === 0 ? (
        <ResourceStateCard
          eyebrow={eyebrow}
          title={
            hasFilters
              ? "Sin resultados"
              : `Sin ${title.toLowerCase()} accesibles`
          }
          message={
            hasFilters
              ? "Prueba con otros filtros."
              : "No hay informacion disponible para tu perfil."
          }
        />
      ) : (
        <ul className={["data-list", listClassName].filter(Boolean).join(" ")} aria-live="polite">
          {items.map((item) => (
            <li className={renderItem ? undefined : "home-card data-list__item"} key={item.id}>
              {renderItem ? renderItem(item) : columns.map((column, index) => (
                <div key={column.label}>
                  <span>{column.label}</span>
                  <strong>
                    {index === 0 && detailPath ? (
                      <Link
                        className="data-list__detail-link"
                        to={detailPath(item)}
                        aria-label={`Ver ficha de ${String(column.render(item))}`}
                      >
                        {column.render(item)}
                      </Link>
                    ) : (
                      column.render(item)
                    )}
                  </strong>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
      {(meta?.previous || meta?.next) && (
        <nav
          className="grupos-pagination"
          aria-label={`Paginacion de ${title.toLowerCase()}`}
        >
          <button
            type="button"
            disabled={!meta.previous}
            onClick={() => onPageChange(page - 1)}
          >
            Anterior
          </button>
          <span>Pagina {page}</span>
          <button
            type="button"
            disabled={!meta.next}
            onClick={() => onPageChange(page + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
