import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { useAuth } from "../../features/auth/hooks/useAuth";
import { AppHeader } from "./AppHeader";
import { MobileBottomNav } from "./MobileBottomNav";
import { MobileSearchOverlay } from './MobileSearchOverlay'
import { RightPanel } from './RightPanel'
import { Sidebar } from "./Sidebar";

export function AppShell({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)

  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    // React Router does not reset the document scroll position on navigation.
    // Start each new application route at its heading; detail-section links
    // handle their own hash-based scrolling after their content is ready.
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  async function handleLogout() {
    await logout();
    toast.success("Sesion cerrada");
    navigate("/login");
  }

  return (
    <div className="shell-wrapper">
      <a className="skip-link" href="#main-content">
        Saltar al contenido principal
      </a>
      <AppHeader
        user={user}
        onMenuClick={() => setIsSidebarOpen((current) => !current)}
        isMenuOpen={isSidebarOpen}
        onSearchClick={() => setIsSearchOpen(true)}
        onRightPanelClick={() => setIsRightPanelOpen((current) => !current)}

      />
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onLogout={handleLogout}
      />
      <main
        ref={mainRef}
        id="main-content"
        className={`shell-main ${isRightPanelOpen ? 'right-chat-active' : ''}`}
        tabIndex={-1}
      >
        <div className="shell-main__bottom">  
          <div className="shell-main__left">{children}</div>
        </div>
      </main>
      <RightPanel isOpen={isRightPanelOpen} />

      <MobileBottomNav />
      <MobileSearchOverlay isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

    </div>
  );
}
