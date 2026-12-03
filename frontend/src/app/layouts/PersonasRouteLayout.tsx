import { useMatch } from "react-router-dom";

import { useAuth } from "../../features/auth/hooks/useAuth";
import { PersonasLayout } from "../../features/personas/PersonasLayout";
import { ForbiddenPage } from "../pages/ForbiddenPage";
import { AppShell } from "./AppShell";
import { canSeeNavItem, getNavItemById } from "./navigation";

/**
 * Shares the application shell for every people route while keeping guardian
 * access limited to a directly authorized beneficiary record.
 */
export function PersonasRouteLayout() {
  const { user } = useAuth();
  const personasItem = getNavItemById("personas");
  const canManagePersonas = Boolean(
    personasItem && canSeeNavItem(user, personasItem),
  );
  const isDirectBeneficiarioRoute = useMatch(
    "/app/personas/beneficiarios/:beneficiarioId",
  );

  if (
    !user ||
    (!canManagePersonas && (!user.is_apoderado || !isDirectBeneficiarioRoute))
  ) {
    return <ForbiddenPage />;
  }

  return (
    <AppShell>
      <PersonasLayout showSubnav={canManagePersonas} />
    </AppShell>
  );
}
