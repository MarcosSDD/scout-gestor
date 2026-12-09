import type { PersonaCardMeta } from "../../../../api/personasApi";
import { PersonCard } from "../../../../shared/ui/PersonCard";
import { useAuthorizedPersonaPhoto } from "../hooks/useAuthorizedPersonaPhoto";

type Props = {
  personaId: number;
  name: string;
  role: string;
  to: string;
  cardMeta?: PersonaCardMeta;
  inactive?: boolean;
};

export function PersonaListCard(props: Props) {
  const avatarSrc = useAuthorizedPersonaPhoto({
    personaId: props.personaId,
    available: props.cardMeta?.foto_disponible,
    canDownload: props.cardMeta?.can_download_photo,
  });

  return <PersonCard name={props.name} role={props.role} to={props.to} inactive={props.inactive} avatarSrc={avatarSrc}
    avatarAlt={`Foto de ${props.name}`} avatarFallbackSrc="/images/avatar-default.svg"
    fallbackAlt="Avatar predeterminado" />;
}
