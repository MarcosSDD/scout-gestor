import { PersonaDetailContent } from "../common/components/PersonInformation";

export function PersonaDetailPage({
  own,
  forcedId,
}: {
  own?: boolean;
  forcedId?: number | null;
} = {}) {
  return <PersonaDetailContent own={own} forcedId={forcedId} />;
}
