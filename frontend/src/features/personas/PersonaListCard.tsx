import { useEffect, useState } from "react";

import type { PersonaCardMeta } from "../../api/personasApi";
import { downloadPrivatePhoto, revokePrivateFile } from "../../api/privateFileApi";
import { useAuth } from "../auth/hooks/useAuth";
import { PersonCard } from "../../shared/ui/PersonCard";

type Props = {
  personaId: number;
  name: string;
  role: string;
  to: string;
  cardMeta?: PersonaCardMeta;
};

export function PersonaListCard(props: Props) {
  const { user } = useAuth();
  const allowed = props.cardMeta?.foto_disponible === true &&
    props.cardMeta?.can_download_photo === true && user != null;
  // Remount before rendering another identity or permission scope, never showing its old photo.
  return <ScopedPersonaCard key={JSON.stringify([user?.id, props.personaId, props.to, allowed])}
    {...props} allowed={allowed} />;
}

function ScopedPersonaCard({ personaId, name, role, to, allowed }: Props & { allowed: boolean }) {
  const [avatarSrc, setAvatarSrc] = useState<string>();

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    let url: string | undefined;
    void downloadPrivatePhoto(personaId).then((file) => {
      if (!active) {
        revokePrivateFile(file.url);
        return;
      }
      url = file.url;
      setAvatarSrc(url);
    }).catch(() => {
      // A denied, missing or unavailable photo uses the neutral local avatar.
    });
    return () => {
      active = false;
      revokePrivateFile(url);
    };
  }, [allowed, personaId]);

  return <PersonCard name={name} role={role} to={to} avatarSrc={avatarSrc}
    avatarAlt={`Foto de ${name}`} avatarFallbackSrc="/images/avatar-default.svg"
    fallbackAlt="Avatar predeterminado" />;
}
