import { GroupCard, type GroupCardProps } from "../../../shared/ui/GroupCard";
import { useAuthorizedUnidadImage } from "../hooks/useAuthorizedUnidadImage";

type Props = GroupCardProps & {
  unidadId: number;
  logoAvailable?: boolean;
  portadaAvailable?: boolean;
  version?: string;
};

/** Supplies authorized private images while keeping GroupCard presentational. */
export function UnidadBrandingCard({
  unidadId, logoAvailable, portadaAvailable, version, ...props
}: Props) {
  const avatarSrc = useAuthorizedUnidadImage({ unidadId, field: "logo", available: logoAvailable, version });
  const coverSrc = useAuthorizedUnidadImage({ unidadId, field: "portada", available: portadaAvailable, version });
  return <GroupCard {...props} avatarSrc={avatarSrc} coverSrc={coverSrc} />;
}
