import { useEffect, useState } from "react";

import {
  downloadPrivatePersonaCover,
  downloadPrivatePhoto,
  revokePrivateFile,
} from "../../../../api/privateFileApi";
import { useAuth } from "../../../auth/hooks/useAuth";

type Options = {
  personaId?: number;
  available?: boolean;
  canDownload?: boolean;
  version?: string;
};

type ImageKind = "foto" | "portada";

function useAuthorizedPersonaImage({
  personaId,
  available = false,
  canDownload = false,
  version,
  kind,
}: Options & { kind: ImageKind }) {
  const { user } = useAuth();
  const allowed = Boolean(user && personaId && available && canDownload);
  const imageKey = JSON.stringify([user?.id, personaId, kind, version, allowed]);
  const [image, setImage] = useState<{ key: string; url?: string }>({ key: "" });

  useEffect(() => {
    if (!allowed || !personaId) return;
    let active = true;
    let objectUrl: string | undefined;
    const download = kind === "foto" ? downloadPrivatePhoto : downloadPrivatePersonaCover;
    void download(personaId).then((file) => {
      objectUrl = file.url;
      if (active) setImage({ key: imageKey, url: objectUrl });
      else revokePrivateFile(objectUrl);
    }).catch(() => {
      // The card falls back to a public default without exposing download failures.
    });
    return () => {
      active = false;
      revokePrivateFile(objectUrl);
    };
  }, [allowed, imageKey, kind, personaId]);

  return image.key === imageKey ? image.url : undefined;
}

/** Downloads a private persona photo only for the current authorized identity. */
export function useAuthorizedPersonaPhoto({
  personaId,
  available = false,
  canDownload = false,
  version,
}: Options) {
  return useAuthorizedPersonaImage({ personaId, available, canDownload, version, kind: "foto" });
}

/** Downloads an authorized private person cover and revokes its object URL on cleanup. */
export function useAuthorizedPersonaCover(options: Options) {
  return useAuthorizedPersonaImage({ ...options, kind: "portada" });
}
