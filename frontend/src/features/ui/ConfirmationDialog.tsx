import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FiAlertTriangle } from "react-icons/fi";

import styles from "./ConfirmationDialog.module.css";

type ConfirmationDialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  isPending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Reusable top-layer confirmation dialog for consequential domain actions. */
export function ConfirmationDialog({
  open,
  title,
  children,
  confirmLabel,
  pendingLabel = "Guardando…",
  isPending = false,
  onCancel,
  onConfirm,
}: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        cancelRef.current?.focus();
      }
      return;
    }
    if (dialog.open) dialog.close();
  }, [open]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!isPending) onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPending) onCancel();
      }}
    >
      <div className={styles.panel}>
        <span className={styles.icon} aria-hidden="true"><FiAlertTriangle /></span>
        <div className={styles.content}>
          <p className={styles.eyebrow}>Acción importante</p>
          <h2 id={titleId}>{title}</h2>
          <div className={styles.message}>{children}</div>
        </div>
        <div className={styles.actions}>
          <button ref={cancelRef} className={styles.cancel} type="button" onClick={onCancel} disabled={isPending}>
            Cancelar
          </button>
          <button className={styles.confirm} type="button" onClick={onConfirm} disabled={isPending}>
            {isPending ? pendingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
