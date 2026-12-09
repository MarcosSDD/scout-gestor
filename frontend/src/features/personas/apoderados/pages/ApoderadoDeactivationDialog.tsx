import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./ApoderadoDeactivationDialog.module.css";

export function ApoderadoDeactivationDialog({
  open,
  units,
  isPending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  units: Array<{ id: number; nombre: string }>;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (values: { unidad_id: number; motivo_baja: string }) => Promise<unknown>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [unitId, setUnitId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  async function confirm() {
    const unidad_id = Number(unitId);
    const motivo_baja = reason.trim();
    if (!unidad_id || !motivo_baja) {
      setError("Selecciona una unidad e indica el motivo de la desactivación.");
      return;
    }
    try {
      setError("");
      await onConfirm({ unidad_id, motivo_baja });
      onCancel();
    } catch {
      setError("No fue posible desactivar al apoderado. Inténtalo nuevamente.");
    }
  }
  return createPortal(
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault(); if (!isPending) onCancel();
    }}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>Acción importante</p>
        <h2 id={titleId}>Desactivar apoderado</h2>
        <p>Se retirarán todos sus vínculos en la unidad seleccionada. Si un beneficiario no tiene otro apoderado activo, también será desactivado. Las demás unidades no serán afectadas.</p>
        <label>Unidad
          <select value={unitId} onChange={(event) => setUnitId(event.target.value)} disabled={isPending}>
            <option value="">Selecciona una unidad</option>
            {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.nombre}</option>)}
          </select>
        </label>
        <label>Motivo de la desactivación
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} disabled={isPending} rows={3} />
        </label>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}>
          <button type="button" onClick={onCancel} disabled={isPending}>Cancelar</button>
          <button type="button" className={styles.danger} onClick={() => void confirm()} disabled={isPending}>
            {isPending ? "Desactivando…" : "Desactivar"}
          </button>
        </div>
      </div>
    </dialog>, document.body,
  );
}
