import { useContext, useEffect, useState } from "react";

import { downloadPrivateUnidadImage, revokePrivateFile } from "../../../api/privateFileApi";
import { AuthContext } from "../../auth/session/AuthContext";

/** Private unit image URL, revoked when its authorization scope changes. */
export function useAuthorizedUnidadImage({
  unidadId,
  field,
  available,
  version,
}: {
  unidadId?: number;
  field: "logo" | "portada";
  available?: boolean;
  version?: string;
}) {
  // Public fallbacks remain usable in isolated cards/tests; private downloads
  // require the authenticated provider that exists in the app shell.
  const user = useContext(AuthContext)?.user;
  const allowed = Boolean(user && unidadId && available);
  const key = JSON.stringify([user?.id, unidadId, field, version, allowed]);
  const [image, setImage] = useState<{ key: string; url?: string }>({ key: "" });
  useEffect(() => {
    if (!allowed || !unidadId) return;
    let active = true;
    let objectUrl: string | undefined;
    void downloadPrivateUnidadImage(unidadId, field).then(({ url }) => {
      objectUrl = url;
      if (active) setImage({ key, url });
      else revokePrivateFile(url);
    }).catch(() => undefined);
    return () => {
      active = false;
      revokePrivateFile(objectUrl);
    };
  }, [allowed, field, key, unidadId]);
  return image.key === key ? image.url : undefined;
}
