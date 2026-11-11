import { useEffect, useState } from "react";

import {
  downloadPrivatePhoto,
  revokePrivateFile,
} from "../../api/privateFileApi";
import { useAuth } from "../auth/useAuth";

type Options = {
  personaId?: number;
  available?: boolean;
  canDownload?: boolean;
  version?: string;
};

/** Downloads a private persona photo only for the current authorized identity. */
export function useAuthorizedPersonaPhoto({
  personaId,
  available = false,
  canDownload = false,
  version,
}: Options) {
  const { user } = useAuth();
  const allowed = Boolean(user && personaId && available && canDownload);
  const photoKey = JSON.stringify([user?.id, personaId, version, allowed]);
  const [photo, setPhoto] = useState<{ key: string; url?: string }>({ key: "" });

  useEffect(() => {
    if (!allowed || !personaId) return;
    let active = true;
    let objectUrl: string | undefined;
    void downloadPrivatePhoto(personaId).then((file) => {
      objectUrl = file.url;
      if (active) setPhoto({ key: photoKey, url: objectUrl });
      else revokePrivateFile(objectUrl);
    }).catch(() => {
      // The card falls back to its neutral avatar without exposing download failures.
    });
    return () => {
      active = false;
      revokePrivateFile(objectUrl);
    };
  }, [allowed, personaId, photoKey]);

  return photo.key === photoKey ? photo.url : undefined;
}
