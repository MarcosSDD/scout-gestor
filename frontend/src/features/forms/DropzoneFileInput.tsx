import { FiFile, FiImage, FiUploadCloud, FiX } from "react-icons/fi";
import { useState } from "react";
import { useDropzone, type Accept, type FileRejection } from "react-dropzone";
import styles from "./DropzoneFileInput.module.css";

type DropzoneFileInputProps = {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  accept: Accept;
  maxSize: number;
  file?: File;
  disabled?: boolean;
  onFileChange: (file?: File) => void;
  kind?: "document" | "image";
};

function formatFileSize(size: number) {
  if (size < 1024 * 1024) return `${Math.ceil(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function rejectionMessage(rejections: FileRejection[]) {
  const codes = new Set(rejections.flatMap(({ errors }) => errors.map(({ code }) => code)));
  if (codes.has("file-too-large")) return "El archivo supera el tamaño máximo permitido.";
  if (codes.has("file-invalid-type")) return "El tipo de archivo no está permitido.";
  return "No fue posible seleccionar este archivo. Intenta nuevamente.";
}

/** Accessible file picker with drag-and-drop as an optional convenience. */
export function DropzoneFileInput({
  name,
  label,
  hint,
  error,
  accept,
  maxSize,
  file,
  disabled = false,
  onFileChange,
  kind = "document",
}: DropzoneFileInputProps) {
  const fieldId = name;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const [rejection, setRejection] = useState<string>();
  const [inputKey, setInputKey] = useState(0);
  const displayError = error ?? rejection;
  const displayErrorId = displayError ? `${fieldId}-error` : undefined;

  const { getRootProps, getInputProps, open, isDragActive } = useDropzone({
    accept,
    maxSize,
    multiple: false,
    disabled,
    noClick: true,
    noKeyboard: true,
    onDropAccepted: ([accepted]) => {
      setRejection(undefined);
      onFileChange(accepted);
    },
    onDropRejected: (rejections) => setRejection(rejectionMessage(rejections)),
  });
  const Icon = kind === "image" ? FiImage : FiFile;

  return (
    <div className={styles.field} id={`${fieldId}-field`}>
      <label htmlFor={fieldId}>{label}</label>
      <div
        {...getRootProps({
          className: `${styles.dropzone}${isDragActive ? ` ${styles.dragActive}` : ""}${displayError ? ` ${styles.invalid}` : ""}`,
          "aria-describedby": [hintId, displayErrorId].filter(Boolean).join(" ") || undefined,
          "aria-invalid": Boolean(displayError),
        })}
      >
        <input
          key={inputKey}
          {...getInputProps({
            id: fieldId,
            name,
            "aria-describedby": undefined,
            onClick: (event) => { event.currentTarget.value = ""; },
          })}
        />
        <FiUploadCloud className={styles.uploadIcon} aria-hidden="true" />
        <p>{isDragActive ? "Suelta el archivo aquí" : "Arrastra un archivo aquí o selecciónalo desde tu equipo."}</p>
        <button className={styles.selectButton} type="button" onClick={open} disabled={disabled}>
          Seleccionar archivo
        </button>
      </div>
      {file ? (
        <div className={styles.selectedFile} role="status">
          <Icon aria-hidden="true" />
          <span><strong>{file.name}</strong><small>{formatFileSize(file.size)}</small></span>
          <button
            className={styles.removeButton}
            type="button"
            onClick={() => {
              setRejection(undefined);
              setInputKey((key) => key + 1);
              onFileChange(undefined);
            }}
            disabled={disabled}
            aria-label={`Quitar ${file.name}`}
          >
            <FiX aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {hint ? <small id={hintId}>{hint}</small> : null}
      {displayError ? <p className="form-control__error" id={displayErrorId}>{displayError}</p> : null}
    </div>
  );
}
