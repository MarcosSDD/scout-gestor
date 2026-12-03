import { useState } from "react";
import { Link } from "react-router-dom";
import { FiCalendar, FiCheckCircle, FiGrid, FiGitBranch, FiUserCheck, FiUsers } from "react-icons/fi";

import type { ApoderadoBeneficiarioListItem } from "../../../../api/personasApi";
import { DetailFields } from "../../../../shared/details/DetailFields";
import { SectionHeader } from "../../../../shared/details/SectionHeader";
import { useApoderadoBeneficiariosQuery } from "../hooks/useApoderadosQueries";
import styles from "../../common/styles/PersonaDetailPage.module.css";
import managerStyles from "../../common/styles/RelationshipForms.module.css";

export function ApoderadoBeneficiariosList({
  apoderadoId,
  onUnlink,
}: {
  apoderadoId: number;
  /** Optional guardian-management action rendered only inside the manager. */
  onUnlink?: (relation: ApoderadoBeneficiarioListItem) => void;
}) {
  const [page, setPage] = useState(1);
  const relations = useApoderadoBeneficiariosQuery(apoderadoId, page);
  const meta = relations.data?.meta;
  return (
    <section
      id="beneficiarios"
      className={`home-card ${styles.section}`}
      tabIndex={-1}
      aria-labelledby="guardian-beneficiaries-title"
    >
      <SectionHeader id="guardian-beneficiaries-title" title="Beneficiarios" icon={<FiUsers />} />
      {relations.isLoading ? <p role="status">Cargando beneficiarios…</p> : null}
      {relations.isError ? (
        <p role="alert">No fue posible cargar los beneficiarios.</p>
      ) : null}
      {!relations.isLoading && !relations.isError && !relations.data?.data.length ? (
        <p>No hay beneficiarios registrados para este apoderado.</p>
      ) : null}
      {relations.data?.data.length ? (
        <div className={styles.guardianList}>
          {relations.data.data.map((relation) => (
            <ApoderadoBeneficiarioCard
              key={relation.id}
              relation={relation}
              onUnlink={onUnlink}
            />
          ))}
        </div>
      ) : null}
      {meta?.previous || meta?.next ? (
        <nav className="assignment-pagination" aria-label="Paginación de beneficiarios">
          <button
            type="button"
            className="button button--secondary"
            disabled={!meta.previous}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Anterior
          </button>
          <span>Página {page}</span>
          <button
            type="button"
            className="button button--secondary"
            disabled={!meta.next}
            onClick={() => setPage((current) => current + 1)}
          >
            Siguiente
          </button>
        </nav>
      ) : null}
    </section>
  );
}

function ApoderadoBeneficiarioCard({
  relation,
  onUnlink,
}: {
  relation: ApoderadoBeneficiarioListItem;
  onUnlink?: (relation: ApoderadoBeneficiarioListItem) => void;
}) {
  return (
    <article
      className={styles.guardianCard}
      aria-labelledby={`beneficiary-${relation.id}-title`}
    >
      <h3 id={`beneficiary-${relation.id}-title`}>
        <Link to={`/app/personas/beneficiarios/${relation.beneficiario}`}>
          {relation.beneficiario_persona_nombre}
        </Link>
      </h3>
      <DetailFields
        items={[
          { label: "Unidad", value: relation.beneficiario_unidad_nombre, icon: <FiGrid /> },
          { label: "Rama", value: relation.beneficiario_rama_nombre, icon: <FiGitBranch /> },
          { label: "Parentesco", value: relation.parentesco, icon: <FiUsers /> },
          {
            label: "Autoriza salidas a terreno",
            value: relation.autoriza_salidas_terreno,
            icon: <FiCheckCircle />,
          },
          { label: "Fecha de autorización", value: relation.fecha_autorizacion, icon: <FiCalendar /> },
          { label: "Estado", value: relation.beneficiario_persona_estado, icon: <FiUserCheck /> },
        ]}
      />
      {relation.can_manage ? (
        <>
          <Link className="secondary-link" to={`/app/personas/apoderados/${relation.apoderado}/editar`}>
            Editar vínculo
          </Link>
          {onUnlink ? (
            <button className={managerStyles.removeButton} type="button" onClick={() => onUnlink(relation)}>
              Desasociar
            </button>
          ) : null}
        </>
      ) : null}
    </article>
  );
}
