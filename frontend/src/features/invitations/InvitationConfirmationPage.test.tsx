import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { InvitationConfirmationPage } from "./InvitationConfirmationPage";
import {
  useInvitationConfirmationQuery,
  useUpdateInvitationPasswordMutation,
} from "./useInvitationQueries";

vi.mock("./useInvitationQueries", () => ({
  useInvitationConfirmationQuery: vi.fn(),
  useUpdateInvitationPasswordMutation: vi.fn(),
}));

function renderPage(token = "a".repeat(64)) {
  return render(
    <MemoryRouter initialEntries={[`/confirm/${token}`]}>
      <Routes>
        <Route path="/confirm/:token" element={<InvitationConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("InvitationConfirmationPage", () => {
  const mutateAsync = vi.fn();

  beforeEach(() => {
    mutateAsync.mockReset();
    vi.mocked(useInvitationConfirmationQuery).mockReturnValue({
      isLoading: false,
      error: null,
      data: { data: { valid: true, expires_at: "2026-11-27T12:00:00Z" } },
    } as never);
    vi.mocked(useUpdateInvitationPasswordMutation).mockReturnValue({
      isPending: false,
      error: null,
      mutateAsync,
    } as never);
  });

  it("submits the password update and offers login after confirmation", async () => {
    const user = userEvent.setup();
    mutateAsync.mockResolvedValue({ success: true });
    renderPage();

    await user.type(screen.getByLabelText("Contraseña"), "A-secure-password-123");
    await user.type(screen.getByLabelText("Confirmar contraseña"), "A-secure-password-123");
    await user.click(screen.getByRole("button", { name: "Confirmar cuenta" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
      password: "A-secure-password-123",
      password_confirmation: "A-secure-password-123",
    }));
    expect(await screen.findByText("Tu cuenta fue confirmada. Ya puedes iniciar sesión.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir al inicio de sesión" })).toHaveAttribute("href", "/login");
  });

  it("keeps the form and announces a server error when confirmation fails", async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValue({
      success: false,
      error: {
        code: "invalid",
        message: "La invitación no es válida o expiró",
        details: { token: "La invitación no es válida o expiró" },
        status: 400,
      },
    });
    renderPage();

    await user.type(screen.getByLabelText("Contraseña"), "A-secure-password-123");
    await user.type(screen.getByLabelText("Confirmar contraseña"), "A-secure-password-123");
    await user.click(screen.getByRole("button", { name: "Confirmar cuenta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("La invitación no es válida o expiró");
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
  });

  it("does not show a form when a used invitation link is reopened", () => {
    vi.mocked(useInvitationConfirmationQuery).mockReturnValue({
      isLoading: false,
      error: { success: false },
      data: undefined,
    } as never);
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado.");
    expect(screen.queryByLabelText("Contraseña")).not.toBeInTheDocument();
  });
});
