import type { ReactNode } from "react";

import { useAuth } from "../../features/auth/hooks/useAuth";
import { ForbiddenPage } from "../pages/ForbiddenPage";
import { AppShell } from "./AppShell";
import {
  canSeeNavItem,
  getNavItemById,
  type ShellNavItemId,
} from "./navigation";

type AppPageProps = {
  navItemId: ShellNavItemId;
  children: ReactNode;
};

export function AppPage({ navItemId, children }: AppPageProps) {
  const { user } = useAuth();
  // Verifica si el usuario tiene acceso al navItemId especificado
  const navItem = getNavItemById(navItemId);
  // Si no tiene acceso, redirige a la página de Forbidden
  if (!navItem || !canSeeNavItem(user, navItem)) {
    return <ForbiddenPage />;
  }

  return <AppShell>{children}</AppShell>;
}
