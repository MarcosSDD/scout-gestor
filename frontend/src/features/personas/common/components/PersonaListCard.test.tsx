import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { downloadPrivatePhoto, revokePrivateFile } from "../../../../api/privateFileApi";
import type { PersonaCardMeta } from "../../../../api/personasApi";
import { AuthContext } from "../../../auth/session/AuthContext";
import { PersonaListCard } from "./PersonaListCard";
import { cardAuth } from "../testing/cardTestAuth";

vi.mock("../../../../api/privateFileApi", () => ({ downloadPrivatePhoto: vi.fn(), revokePrivateFile: vi.fn() }));
const allowed = { foto_disponible: true, can_download_photo: true };
function card(meta?: PersonaCardMeta, personaId = 42, userId: number | null = 1) {
  return <AuthContext value={{ ...cardAuth, user: userId === null ? null : { ...cardAuth.user!, id: userId } }}>
    <MemoryRouter><PersonaListCard name="Ana Rojas" role="Adulto" to="/app/personas/adultos/7"
      personaId={personaId} cardMeta={meta} /></MemoryRouter>
  </AuthContext>;
}

describe("PersonaListCard", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([undefined, { ...allowed, foto_disponible: false }, { ...allowed, can_download_photo: false }])(
    "uses local default without downloading when metadata does not authorize: %s", (meta) => {
      render(card(meta));
      expect(screen.getByRole("img")).toHaveAttribute("src", "/images/avatar-default.svg");
      expect(downloadPrivatePhoto).not.toHaveBeenCalled();
    },
  );

  it.each([401, 403, 404, 500])("keeps default on download error %s", async (status) => {
    vi.mocked(downloadPrivatePhoto).mockRejectedValue({ status });
    render(card(allowed));
    await waitFor(() => expect(downloadPrivatePhoto).toHaveBeenCalledWith(42));
    expect(screen.getByRole("img")).toHaveAttribute("src", "/images/avatar-default.svg");
  });

  it("releases photos on identity, permission, session changes and unmount", async () => {
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({ url: "blob:first", filename: undefined });
    const view = render(card(allowed));
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:first"));
    expect(downloadPrivatePhoto).toHaveBeenCalledWith(42);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/app/personas/adultos/7");
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({ url: "blob:second", filename: undefined });
    view.rerender(card(allowed, 43));
    expect(revokePrivateFile).toHaveBeenCalledWith("blob:first");
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:second"));
    view.rerender(card(undefined, 43));
    expect(revokePrivateFile).toHaveBeenCalledWith("blob:second");
    expect(screen.getByRole("img")).toHaveAttribute("src", "/images/avatar-default.svg");
    view.rerender(card(allowed, 43));
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:second"));
    vi.mocked(downloadPrivatePhoto).mockResolvedValue({ url: "blob:session", filename: undefined });
    view.rerender(card(allowed, 43, 2));
    expect(screen.getByRole("img")).toHaveAttribute("src", "/images/avatar-default.svg");
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:session"));
    view.unmount();
    expect(revokePrivateFile).toHaveBeenCalledWith("blob:session");
  });

  it("revokes late resolutions after logout and does not download anonymously", async () => {
    let resolve!: (file: { url: string; filename: undefined }) => void;
    vi.mocked(downloadPrivatePhoto).mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = render(card(allowed));
    view.rerender(card(allowed, 42, null));
    await act(async () => resolve({ url: "blob:late", filename: undefined }));
    expect(revokePrivateFile).toHaveBeenCalledWith("blob:late");
    expect(downloadPrivatePhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("img")).toHaveAttribute("src", "/images/avatar-default.svg");
  });
});
