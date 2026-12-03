import { render, screen, waitFor } from "@testing-library/react";

import {
  downloadPrivatePhoto,
  revokePrivateFile,
} from "../../../../api/privateFileApi";
import { PrivatePhoto } from "./PrivatePhoto";

vi.mock("../../../../api/privateFileApi", () => ({
  downloadPrivatePhoto: vi.fn(),
  revokePrivateFile: vi.fn(),
}));

const downloadPrivatePhotoMock = vi.mocked(downloadPrivatePhoto);
const revokePrivateFileMock = vi.mocked(revokePrivateFile);

describe("PrivatePhoto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not request a photo without explicit availability and capability", () => {
    render(
      <PrivatePhoto
        personaId={7}
        available
        permissions={{ can_download_photo: false }}
      />,
    );

    expect(downloadPrivatePhotoMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("downloads an authorized photo and revokes its object URL on cleanup", async () => {
    downloadPrivatePhotoMock.mockResolvedValue({
      url: "blob:persona-7",
      filename: "foto.jpg",
    });
    const view = render(
      <PrivatePhoto
        personaId={7}
        available
        permissions={{ can_download_photo: true }}
        version="v1"
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Cargando foto");
    expect(await screen.findByRole("img", { name: "Foto de perfil autorizada" })).toHaveAttribute(
      "src",
      "blob:persona-7",
    );

    view.unmount();
    expect(revokePrivateFileMock).toHaveBeenCalledWith("blob:persona-7");
  });

  it("does not expose the previous identity while a new photo loads", async () => {
    let resolveSecond: ((value: { url: string; filename: string }) => void) | undefined;
    downloadPrivatePhotoMock
      .mockResolvedValueOnce({ url: "blob:persona-7", filename: "foto-7.jpg" })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const permissions = { can_download_photo: true };
    const view = render(
      <PrivatePhoto personaId={7} available permissions={permissions} />,
    );
    expect(await screen.findByRole("img")).toHaveAttribute("src", "blob:persona-7");

    view.rerender(
      <PrivatePhoto personaId={8} available permissions={permissions} />,
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando foto");

    resolveSecond?.({ url: "blob:persona-8", filename: "foto-8.jpg" });
    await waitFor(() =>
      expect(screen.getByRole("img")).toHaveAttribute("src", "blob:persona-8"),
    );
  });

  it("renders a non-sensitive fallback when the download fails", async () => {
    downloadPrivatePhotoMock.mockRejectedValue(new Error("denied"));
    render(
      <PrivatePhoto
        personaId={7}
        available
        permissions={{ can_download_photo: true }}
      />,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "La foto no está disponible ahora.",
    );
  });
});
