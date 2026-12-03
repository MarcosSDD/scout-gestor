import type { AuthContextValue } from "../../../auth/session/AuthContext";

export const cardAuth: AuthContextValue = {
  status: "authenticated",
  isAuthenticated: true,
  user: {
    id: 1, username: "scout", email: "", first_name: "", last_name: "",
    is_staff: false, is_superuser: false, persona_id: null,
    responsable_grupo_ids: [], unidad_roles: [], is_apoderado: false,
  },
  login: async () => { throw new Error("Not used"); },
  logout: async () => {},
};
