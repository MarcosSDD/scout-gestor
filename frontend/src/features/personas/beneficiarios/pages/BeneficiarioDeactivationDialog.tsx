import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./BeneficiarioDeactivationDialog.module.css";

type BeneficiarioDeactivationDialogProps = {
  open: boolean;
  isPending: boolean;
  apoderadosActivos: number;
  apoderadosQueSeDeshabilitaran: number;
  onCancel: () => void;
  onConfirm: (motivoBaja: string) => Promise<void>;
};

export function BeneficiarioDeactivationDialog({
  open,
  isPending,
  apoderadosActivos,
  apoderadosQueSeDeshabilitaran,
  onCancel,
  onConfirm,
}: BeneficiarioDeactivationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const reasonId = useId();
  const errorId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      restoreFocusRef.current = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
      if (!dialog.open) {
        if (dialog.showModal) dialog.showModal();
        else dialog.setAttribute("open", "");
      }
      reasonRef.current?.focus();
      return;
    }
    if (dialog.open) {
      if (dialog.close) dialog.close();
      else dialog.removeAttribute("open");
    }
    restoreFocusRef.current?.focus();
    restoreFocusRef.current = null;
  }, [open]);

  function close() {
    if (!isPending) onCancel();
  }

  async function confirm() {
    const motivoBaja = reason.trim();
    if (!motivoBaja) {
      setError("Indica el motivo de la desactivación.");
      reasonRef.current?.focus();
      return;
    }
    setError("");
    try {
      await onConfirm(motivoBaja);
    } catch {
      setError("No fue posible desactivar al beneficiario. Inténtalo nuevamente.");
    }
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={styles.panel}>
        <p className={styles.eyebrow}>Acción importante</p>
        <h2 id={titleId}>Desactivar beneficiario</h2>
        <p>La baja es lógica y conservará su historial.</p>
        <p>
          {apoderadosQueSeDeshabilitaran
            ? `Se desactivarán ${apoderadosQueSeDeshabilitaran} apoderado${apoderadosQueSeDeshabilitaran === 1 ? "" : "es"} asociado${apoderadosQueSeDeshabilitaran === 1 ? "" : "s"} que no ${apoderadosQueSeDeshabilitaran === 1 ? "tiene" : "tienen"} otro beneficiario activo.${apoderadosActivos > apoderadosQueSeDeshabilitaran ? " Los demás apoderados se mantendrán vigentes." : ""}`
            : "Los apoderados asociados se mantendrán vigentes."}
        </p>
        <label htmlFor={reasonId}>Motivo de la desactivación</label>
        <textarea
          ref={reasonRef}
          id={reasonId}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          disabled={isPending}
          required
          rows={3}
        />
        {error ? <p id={errorId} className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}>
          <button className={styles.cancel} type="button" onClick={close} disabled={isPending}>
            Cancelar
          </button>
          <button className={styles.confirm} type="button" onClick={() => void confirm()} disabled={isPending}>
            {isPending ? "Desactivando…" : "Aceptar"}
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
