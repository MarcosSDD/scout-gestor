import { Link, useParams } from "react-router-dom";

import { toApiError } from "../../../../api/errors";
import { useProgresionesQuery } from "../hooks/useProgresionesQueries";
import { CicloAsociado } from "../components/CicloAsociado";
import {
  progressionId,
  progressionTypeLabels,
} from "../progresionPresentation";

export function ProgresionesPage() {
  const beneficiario = progressionId(useParams().beneficiarioId);
  const query = useProgresionesQuery(beneficiario);
  return (
    <section className="home-feed" aria-labelledby="progress-title">
      <article className="home-card">
        <div className="page-heading">
          <div>
            <p className="shell-panel-caption">Progresión scout</p>
            <h1 id="progress-title">Registros de progresión</h1>
          </div>
          <Link className="secondary-link" to="nuevo">
            Registrar avance
          </Link>
        </div>
        {query.isLoading ? (
          <p role="status">Cargando registros…</p>
        ) : query.isError ? (
          <p role="alert">{toApiError(query.error).error.message}</p>
        ) : (
          <ul className="progress-list">
            {query.data?.data.length ? (
              query.data.data.map((registro) => (
                <li key={registro.id}>
                  <strong>{progressionTypeLabels[registro.tipo]}</strong>
                  <span>
                    {registro.fecha} ·{" "}
                    {registro.areas.map((area) => area.nombre).join(", ")}
                  </span>
                  {registro.ciclo_resumen ? (
                    <CicloAsociado ciclo={registro.ciclo_resumen} />
                  ) : null}
                  <p>{registro.texto}</p>
                  <Link to={`${registro.id}/editar`}>Editar registro</Link>
                </li>
              ))
            ) : (
              <li>No hay registros de progresión disponibles.</li>
            )}
          </ul>
        )}
      </article>
    </section>
  );
}
