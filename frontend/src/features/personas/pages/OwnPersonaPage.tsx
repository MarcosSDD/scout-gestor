import { useAuth } from "../../auth/hooks/useAuth";
import { BackLink } from "../../../shared/ui/BackLink";
import { PersonaDetailContent } from "../common/components/PersonInformation";

export function OwnPersonaPage() {
  const { user } = useAuth();
  if (!user?.persona_id)
    return (
      <section
        className="home-feed detail-page"
        aria-labelledby="account-title"
      >
        <BackLink to="/app" label="Volver a inicio" />
        <article className="home-card detail-card">
          <p className="shell-panel-caption">Cuenta</p>
          <h1 id="account-title">Mi perfil</h1>
          <p>Tu cuenta no tiene una persona asociada.</p>
        </article>
      </section>
    );
  return <PersonaDetailContent own forcedId={user.persona_id} />;
}
