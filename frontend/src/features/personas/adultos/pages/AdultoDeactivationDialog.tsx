import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./AdultoDeactivationDialog.module.css";

export function AdultoDeactivationDialog({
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
      setError("Indica el motivo de la desactivación.");
      reasonRef.current?.focus();
      return;
    }
    try {
      setError("");
      await onConfirm(value);
      onCancel();
    } catch {
      setError("No fue posible dar de baja al adulto. Inténtalo nuevamente.");
    }
  }
  const close = () => { if (!isPending) onCancel(); };
  return createPortal(
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>Acción importante</p>
        <h2 id={titleId}>Dar de baja adulto</h2>
        <p>Se conservarán su unidad y cargo, pero sus facultades como guiadora o dirigente quedarán deshabilitadas.</p>
        <label htmlFor="adulto-baja-motivo">Motivo de la desactivación</label>
        <textarea ref={reasonRef} id="adulto-baja-motivo" value={reason} onChange={(event) => setReason(event.target.value)} disabled={isPending} rows={3} required />
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}>
          <button type="button" onClick={close} disabled={isPending}>Cancelar</button>
          <button type="button" className={styles.danger} onClick={() => void confirm()} disabled={isPending}>{isPending ? "Desactivando…" : "Dar de baja"}</button>
        </div>
      </div>
    </dialog>, document.body,
  );
}
