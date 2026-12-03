import { useEffect, useState } from "react";

import {
  downloadPrivatePhoto,
  revokePrivateFile,
} from "../../../../api/privateFileApi";
import type { DetailPermissions } from "../../../../api/types";

type PrivatePhotoProps = {
  personaId: number;
  available?: boolean;
  permissions?: DetailPermissions;
  version?: string;
};

export function PrivatePhoto({
  personaId,
  available,
  permissions,
  version,
}: PrivatePhotoProps) {
  const canDownload = available === true && permissions?.can_download_photo === true;
  if (!canDownload) return null;

  return (
    <AuthorizedPrivatePhoto
      key={JSON.stringify([personaId, version])}
      personaId={personaId}
    />
  );
}

function AuthorizedPrivatePhoto({ personaId }: { personaId: number }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | undefined;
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
  }, [personaId]);

  if (failed) {
    return (
      <p className="detail-photo__unavailable" role="status" aria-live="polite">
        La foto no está disponible ahora.
      </p>
    );
  }
  return (
    url ? (
      <img
        className="detail-photo"
        src={url}
        alt="Foto de perfil autorizada"
      />
    ) : (
      <p role="status">Cargando foto…</p>
    )
  );
}
