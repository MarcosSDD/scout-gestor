import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./AdultoDeactivationDialog.module.css";

export function AdultoReactivationDialog({
  open, isPending, onCancel, onConfirm,
}: {
  open: boolean;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      reasonRef.current?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);
  async function confirm() {
    const value = reason.trim();
    if (!value) {
      setError("Indica el motivo de la reactivación.");
      reasonRef.current?.focus();
      return;
    }
    try {
      setError("");
      await onConfirm(value);
      onCancel();
    } catch {
      setError("No fue posible reactivar al adulto. Verifica que su certificado esté vigente.");
    }
  }
  const close = () => { if (!isPending) onCancel(); };
  return createPortal(
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>Acción importante</p>
        <h2 id={titleId}>Reactivar adulto</h2>
        <p>Se conservarán la unidad y el cargo registrados. La reactivación exige un certificado vigente.</p>
        <label htmlFor="adulto-reactivacion-motivo">Motivo de la reactivación</label>
        <textarea ref={reasonRef} id="adulto-reactivacion-motivo" value={reason} onChange={(event) => setReason(event.target.value)} disabled={isPending} rows={3} required />
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}>
          <button type="button" onClick={close} disabled={isPending}>Cancelar</button>
          <button type="button" className={styles.danger} onClick={() => void confirm()} disabled={isPending}>{isPending ? "Reactivando…" : "Reactivar"}</button>
        </div>
      </div>
    </dialog>, document.body,
  );
}
