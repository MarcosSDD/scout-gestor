import { useState } from "react";

import { GrupoStateCard } from "./GrupoStateCard";
import { GrupoDetailContent } from "./GrupoDetailPage";
import { useAccessibleGruposQuery } from "./useGruposQueries";

export function OwnGrupoPage() {
  const gruposQuery = useAccessibleGruposQuery();
  const grupos = gruposQuery.data ?? [];
  const [selectedGrupoId, setSelectedGrupoId] = useState<number | null>(null);

  if (gruposQuery.isLoading) {
    return (
      <GrupoStateCard
        title="Cargando tu grupo..."
        message="Estamos consultando el grupo asociado a tu perfil."
      />
    );
  }
  if (gruposQuery.isError) {
    return (
      <GrupoStateCard
        title="No fue posible cargar tu grupo"
        message="Intenta nuevamente en unos segundos."
        error={gruposQuery.error as never}
        onRetry={() => void gruposQuery.refetch()}
      />
    );
  }
  if (grupos.length === 0) {
    return (
      <GrupoStateCard
        title="Sin grupo asociado"
        message="Tu perfil no tiene un grupo operativo asociado. Solicita una revisión de permisos si corresponde."
      />
    );
  }

  const grupoId = selectedGrupoId ?? (grupos.length === 1 ? grupos[0].id : null);
  if (grupoId !== null) {
    return <GrupoDetailContent grupoId={grupoId} readOnly backLinkTo="/app" />;
  }

  return (
    <section className="home-feed grupos-page" aria-labelledby="own-grupo-title">
      <article className="home-card home-card--hero grupos-hero-card">
        <div>
          <p className="shell-panel-caption">Organizacion</p>
          <h1 id="own-grupo-title">Selecciona un grupo</h1>
          <p>Tu perfil tiene acceso a más de un grupo. Elige cuál deseas consultar.</p>
        </div>
      </article>
      <div className="grupos-list">
        {grupos.map((grupo) => (
          <article className="home-card grupo-list-card" key={grupo.id}>
            <div className="grupo-list-card__heading">
              <div>
                <p className="shell-panel-caption">{grupo.zona_nombre} · {grupo.distrito_nombre}</p>
                <h2>{grupo.nombre_oficial}</h2>
              </div>
              <span className="dashboard-status-badge">{grupo.estado_vigencia}</span>
            </div>
            <button
              className="primary-button grupo-list-card__link"
              type="button"
              onClick={() => setSelectedGrupoId(grupo.id)}
            >
              Ver grupo
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
