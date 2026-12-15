import { useEffect, useRef, useState } from "react";
import { FiDownload, FiFileText } from "react-icons/fi";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { downloadPrivateFichaMedicaAdjunto, revokePrivateFile } from "../../../../api/privateFileApi";
import { uploadFichaMedicaAdjunto, type FichaMedicaAdjunto } from "../../../../api/saludApi";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { useFichaMedicaAdjuntos } from "../hooks/useFichasMedicasQueries";
import styles from "../medical.module.css";

const types = [
  { value: "SEGURO", label: "Seguro" },
  { value: "RECETA", label: "Receta" },
  { value: "CARNET_CONTROL", label: "Carné de control" },
  { value: "OTRO", label: "Otro documento" },
] as const;
const accepted = { "application/pdf": [".pdf"], "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] };
const maxSize = 5 * 1024 * 1024;

export function FichaMedicaAdjuntos({ fichaId }: { fichaId: number }) {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, retry } = useFichaMedicaAdjuntos(fichaId, page);
  const [file, setFile] = useState<File>();
  const [tipo, setTipo] = useState<FichaMedicaAdjunto["tipo"]>("RECETA");
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<number>();
  const [message, setMessage] = useState("");
  const urlRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    downloadController.current?.abort();
    if (timerRef.current) clearTimeout(timerRef.current);
    revokePrivateFile(urlRef.current);
  }, []);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    if (!file) { setMessage("Selecciona un documento para cargar."); return; }
    setUploading(true);
    setMessage("");
    try {
      await uploadFichaMedicaAdjunto(fichaId, tipo, file);
      setFile(undefined);
      toast.success("Documento médico cargado.");
      setPage(1);
      retry();
    } catch (failure) {
      setMessage(toApiError(failure).error.status === 400 ? "Archivo no permitido. Comprueba tipo, contenido y tamaño (máximo 5 MB)." : "No fue posible cargar el documento.");
    } finally { setUploading(false); }
  }

  async function download(adjunto: FichaMedicaAdjunto) {
    if (downloading) return;
    setDownloading(adjunto.id);
    setMessage("");
    const controller = new AbortController();
    downloadController.current = controller;
    try {
      const { url, filename } = await downloadPrivateFichaMedicaAdjunto(fichaId, adjunto.id, controller.signal);
      if (controller.signal.aborted) { revokePrivateFile(url); return; }
      if (timerRef.current) clearTimeout(timerRef.current);
      revokePrivateFile(urlRef.current);
      urlRef.current = url;
      const link = document.createElement("a");
      link.href = url;
      link.download = filename ?? adjunto.nombre_original;
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      timerRef.current = setTimeout(() => {
        revokePrivateFile(url);
        if (urlRef.current === url) urlRef.current = null;
        timerRef.current = null;
      }, 1000);
    } catch {
      if (controller.signal.aborted) return;
      revokePrivateFile(urlRef.current);
      urlRef.current = null;
      setMessage("No fue posible descargar el documento. Es posible que tu acceso haya cambiado.");
    } finally {
      if (downloadController.current === controller) downloadController.current = null;
      if (!controller.signal.aborted) setDownloading(undefined);
    }
  }

  return <section className={styles.section} aria-labelledby="medical-documents-title">
    <h2 id="medical-documents-title"><FiFileText aria-hidden="true" /> Documentos privados</h2>
    <p>Solo personas autorizadas pueden cargar y descargar estos archivos. PDF, JPG, PNG o WebP (hasta 5 MB). No incluyas firmas electrónicas: esta función conserva una copia documental.</p>
    {loading ? <p role="status">Cargando documentos…</p> : null}
    {error ? <p role="alert">No fue posible cargar los documentos. <button type="button" onClick={retry}>Reintentar</button></p> : null}
    {!loading && !error && !data.length ? <p>No hay documentos adjuntos.</p> : null}
    {!error && data.length ? <ul className={styles.list}>{data.map((item) => <li key={item.id}>
      <div><strong>{types.find(({ value }) => value === item.tipo)?.label ?? "Documento"}</strong><span>{item.nombre_original} · {Math.ceil(item.tamano / 1024)} KB</span></div>
      <button type="button" disabled={downloading !== undefined} onClick={() => void download(item)}><FiDownload aria-hidden="true" /> {downloading === item.id ? "Descargando…" : "Descargar"} {item.nombre_original}</button>
    </li>)}</ul> : null}
    {meta && (meta.next || meta.previous) ? <nav className={styles.pagination} aria-label="Paginación de documentos médicos">
      <button type="button" disabled={!meta.previous} onClick={() => setPage((value) => value - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button type="button" disabled={!meta.next} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
    </nav> : null}
    <form className={styles.documentForm} onSubmit={(event) => void send(event)}>
      <FormSelect label="Tipo de documento" name="tipo-adjunto" value={tipo} options={types} disabled={uploading} onChange={(event) => setTipo(event.target.value as FichaMedicaAdjunto["tipo"])} />
      <DropzoneFileInput name="archivo-adjunto" label="Archivo médico" file={file} onFileChange={(next) => { setFile(next); setMessage(""); }} accept={accepted} maxSize={maxSize} disabled={uploading} hint="PDF, JPG, PNG o WebP. Máximo 5 MB. El servidor comprueba el contenido real." />
      <button type="submit" className="primary-button" disabled={uploading}>{uploading ? "Cargando…" : "Cargar documento"}</button>
    </form>
    {message ? <p role="alert">{message}</p> : null}
  </section>;
}
