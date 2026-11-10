import { useEffect, useState } from "react";

import {
  downloadPrivatePhoto,
  revokePrivateFile,
} from "../../api/privateFileApi";
import type { ApiError, DetailPermissions } from "../../api/types";
import { BackLink } from "../ui/BackLink";
import { DetailFields, type DetailItem } from "./DetailFields";
import { DetailState } from "./DetailState";

export type { DetailItem } from "./DetailFields";

function PrivatePhoto({
  personaId,
  available,
  permissions,
  version,
}: {
  personaId: number;
  available?: boolean;
  permissions?: DetailPermissions;
  version?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!available || !permissions?.can_download_photo) return;
    let active = true;
    let createdUrl: string | null = null;
    void downloadPrivatePhoto(personaId)
      .then(({ url: objectUrl }) => {
        createdUrl = objectUrl;
        if (active) setUrl(objectUrl);
        else revokePrivateFile(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      revokePrivateFile(createdUrl);
    };
  }, [personaId, available, permissions?.can_download_photo, version]);
  if (!available || !permissions?.can_download_photo) return null;
  if (failed)
    return (
      <p className="detail-photo__unavailable" role="status" aria-live="polite">
        La foto no está disponible ahora.
      </p>
    );
  return url ? (
    <img className="detail-photo" src={url} alt="Foto de perfil autorizada" />
  ) : (
    <p role="status">Cargando foto…</p>
  );
}

type DetailViewProps = {
  title: string;
  eyebrow: string;
  backTo: string;
  backLabel: string;
  items: DetailItem[];
  isLoading: boolean;
  error: ApiError | null;
  onRetry: () => void;
  personaId?: number;
  photoAvailable?: boolean;
  photoVersion?: string;
  permissions?: DetailPermissions;
};

export function DetailView({
  title,
  eyebrow,
  backTo,
  backLabel,
  items,
  isLoading,
  error,
  onRetry,
  personaId,
  photoAvailable,
  photoVersion,
  permissions,
}: DetailViewProps) {
  if (isLoading || error)
    return (
      <DetailState
        title="la ficha"
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
    );
  return (
    <section className="home-feed detail-page" aria-labelledby="detail-title">
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
      <article className="home-card detail-card">
        <div>
          <p className="shell-panel-caption">{eyebrow}</p>
          <h1 id="detail-title">{title}</h1>
        </div>
        {personaId ? (
          <PrivatePhoto
            key={`${personaId}-${photoAvailable}-${photoVersion}-${permissions?.can_download_photo}`}
            personaId={personaId}
            available={photoAvailable}
            permissions={permissions}
            version={photoVersion}
          />
        ) : null}
        <DetailFields items={items} />
      </article>
    </section>
  );
}
