import { useState } from "react";
import { FiActivity, FiChevronLeft, FiChevronRight, FiPlus } from "react-icons/fi";
import { Link } from "react-router-dom";
import { toApiError } from "../../../../api/errors";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useFichasMedicasList } from "../hooks/useFichasMedicasQueries";
import styles from "../medical.module.css";

export function FichasMedicasSection({ beneficiarioId }: { beneficiarioId: number }) {
  const [page, setPage] = useState(1);
  const { items, meta, loading, error, retry } = useFichasMedicasList(beneficiarioId, page);
  const base = `/app/personas/beneficiarios/${beneficiarioId}/fichas-medicas`;
  return <section id="ficha-medica" className="home-card" tabIndex={-1} aria-labelledby="medical-record-title">
    <div className={styles.heading}>
      <SectionHeader id="medical-record-title" title="Ficha médica" icon={<FiActivity />} />
      <Link className="secondary-link" to={`${base}/nueva`}><FiPlus aria-hidden="true" /> Nueva ficha</Link>
    </div>
    {loading ? <p role="status">Cargando fichas médicas…</p> : null}
    {error ? <p role="alert">{toApiError(error).error.status === 404 ? "No tienes acceso a estas fichas." : "No fue posible cargar las fichas."} <button type="button" onClick={retry}>Reintentar</button></p> : null}
    {!loading && !error && !items.length ? <p>No hay fichas médicas registradas.</p> : null}
    {!error && items.length > 0 ? <ul className={styles.list}>{items.map((item) =>
      <li key={item.id}>
        <div><strong>Ficha del {item.fecha_llenado}</strong><span>Registrada el {new Date(item.created_at).toLocaleDateString("es-CL")}</span></div>
        <div className={styles.actions}><Link to={`${base}/${item.id}`}>Consultar</Link><Link to={`${base}/${item.id}/editar`}>Editar</Link></div>
      </li>,
    )}</ul> : null}
    {meta && (meta.next || meta.previous) ? <nav className={styles.pagination} aria-label="Paginación de fichas médicas">
      <button type="button" disabled={!meta.previous} onClick={() => setPage((current) => current - 1)}><FiChevronLeft aria-hidden="true" /> Anterior</button>
      <span>Página {page}</span>
      <button type="button" disabled={!meta.next} onClick={() => setPage((current) => current + 1)}>Siguiente <FiChevronRight aria-hidden="true" /></button>
    </nav> : null}
  </section>;
}
