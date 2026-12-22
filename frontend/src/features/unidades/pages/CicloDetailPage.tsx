import {
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiFileText,
  FiFlag,
  FiLogOut,
  FiMessageSquare,
} from "react-icons/fi";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";

import type { ApiError } from "../../../api/types";
import { DetailFields, type DetailItem } from "../../../shared/details/DetailFields";
import { DetailView } from "../../../shared/details/DetailView";
import { BackLink } from "../../../shared/ui/BackLink";
import { useCicloQuery } from "../hooks/useStructuralQueries";
import styles from "./CicloDetailPage.module.css";

const asId = (value?: string) => Number(value) || 0;

export function CicloDetailPage() {
  const { unidadId, cicloId } = useParams();
  const unidad = asId(unidadId);
  const cicloIdNumber = asId(cicloId);
  const query = useCicloQuery(cicloIdNumber);
  const ciclo = query.data?.data;
  const backTo = unidad > 0 ? `/app/unidades/${unidad}#ciclos` : "/app/unidades";

  if (!unidad || !cicloIdNumber || (!query.isLoading && !query.error && !ciclo)) {
    return <CicloUnavailable backTo={backTo} />;
  }

  if (query.isLoading || query.error) {
    return (
      <DetailView
        title="Ciclo de trabajo"
        eyebrow="Unidad"
        backTo={backTo}
        backLabel="ciclos"
        items={[]}
        isLoading={query.isLoading}
        error={query.error as ApiError | null}
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (!ciclo || ciclo.unidad !== unidad) {
    return <CicloUnavailable backTo={backTo} />;
  }

  const details: DetailItem[] = [
    { label: "Unidad", value: ciclo.unidad_nombre, icon: <FiFlag /> },
    {
      label: "Estado",
      value: ciclo.activo ? "Activo" : "Cerrado",
      icon: ciclo.activo ? <FiClock /> : <FiCheckCircle />,
    },
    {
      label: "Fecha de inicio",
      value: formatCycleDate(ciclo.fecha_inicio),
      icon: <FiCalendar />,
    },
    {
      label: "Fecha de término",
      value: formatCycleDate(ciclo.fecha_termino),
      icon: <FiCalendar />,
    },
    ...(!ciclo.activo && ciclo.cerrado_at
      ? [
          {
            label: "Fecha de cierre",
            value: formatClosedDate(ciclo.cerrado_at),
            icon: <FiLogOut />,
          },
        ]
      : []),
  ];

  return (
    <section className="home-feed detail-page" aria-labelledby="ciclo-detail-title">
      <article className="home-card detail-card">
        <header className={styles.header}>
          <div>
            <p className="shell-panel-caption">Ciclo de trabajo</p>
            <h1 id="ciclo-detail-title">{ciclo.enfasis}</h1>
          </div>
          <span className={`${styles.status} ${ciclo.activo ? styles.statusActive : styles.statusClosed}`}>
            {ciclo.activo ? <FiClock aria-hidden="true" /> : <FiCheckCircle aria-hidden="true" />}
            {ciclo.activo ? "Activo" : "Cerrado"}
          </span>
        </header>

        <DetailFields items={details} />

        <CycleNotes
          title="Observaciones de inicio"
          icon={<FiMessageSquare />}
          value={ciclo.observaciones_inicio}
        />
        {!ciclo.activo ? (
          <CycleNotes
            title="Observaciones de cierre"
            icon={<FiFileText />}
            value={ciclo.observaciones_salida}
          />
        ) : null}
      </article>
      <BackLink to={backTo} label="Volver a ciclos" />
    </section>
  );
}

function CicloUnavailable({ backTo }: { backTo: string }) {
  return (
    <section className="home-feed detail-page">
      <article className="home-card detail-state" role="alert">
        <h1>Ciclo no disponible</h1>
        <p>El ciclo no existe, no corresponde a esta unidad o ya no está disponible.</p>
      </article>
      <BackLink to={backTo} label="Volver a ciclos" />
    </section>
  );
}

function CycleNotes({ title, icon, value }: { title: string; icon: ReactNode; value: string }) {
  return (
    <section className={styles.notes} aria-label={title}>
      <h2 className={styles.notesTitle}>
        <span className={styles.notesIcon} aria-hidden="true">{icon}</span>
        {title}
      </h2>
      <p className={styles.notesBody}>{value || "Sin observaciones."}</p>
    </section>
  );
}

function formatCycleDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", { dateStyle: "medium" }).format(
    new Date(`${value}T00:00:00`),
  );
}

function formatClosedDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
