import { httpClient } from "./httpClient";
import { confirmInvitation, updateInvitationPassword } from "./invitationsApi";

vi.mock("./httpClient", () => ({ httpClient: { get: vi.fn(), post: vi.fn() } }));

test("confirms invitation through the envelope endpoint", async () => {
  const response = { success: true, message: "ok", data: { valid: true, expires_at: "2099-01-01T00:00:00Z" } };
  vi.mocked(httpClient.get).mockResolvedValueOnce({ data: response });
  await expect(confirmInvitation("token/seguro")).resolves.toEqual(response);
  expect(httpClient.get).toHaveBeenCalledWith("/auth/confirm/token%2Fseguro/");
});

test("updates invitation password without persisting the token", async () => {
  const response = { success: true, message: "ok", data: null };
  vi.mocked(httpClient.post).mockResolvedValueOnce({ data: response });
  await updateInvitationPassword("abc", { password: "password1", password_confirmation: "password1" });
  expect(httpClient.post).toHaveBeenCalledWith("/auth/update-password/", { token: "abc", password: "password1", password_confirmation: "password1" });
});
