import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, RouterProvider, useNavigate } from "react-router-dom";
import { allowDirtyNavigation, useDirtyNavigationGuard } from "./useDirtyNavigationGuard";

function DirtyPage() {
  const dialog = useDirtyNavigationGuard(true);
  const navigate = useNavigate();
  return (
    <>
      <h1>Formulario</h1>
      <Link to="/destino">Salir</Link>
      <button type="button" onClick={() => {
        allowDirtyNavigation();
        navigate("/otro-formulario");
      }}>Guardar correctamente</button>
      {dialog}
    </>
  );
}

describe("useDirtyNavigationGuard", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close(value = "") {
      this.returnValue = value;
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  });

  it("blocks navigation, restores the form on cancel and proceeds on discard", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: "/", element: <DirtyPage /> },
        { path: "/destino", element: <h1>Destino</h1> },
      ],
      { initialEntries: ["/"] },
    );
    render(<RouterProvider router={router} />);
    await user.click(screen.getByRole("link", { name: "Salir" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    expect(
      screen.getByRole("button", { name: "Seguir editando" }),
    ).toHaveFocus();
    expect(dialog).toHaveClass("unsaved-changes-dialog");
    expect(screen.getByRole("button", { name: "Seguir editando" })).toHaveClass(
      "unsaved-changes-dialog__button--secondary",
    );
    expect(
      screen.getByRole("button", { name: "Descartar cambios" }),
    ).toHaveClass("unsaved-changes-dialog__button--destructive");
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(
      screen.getByRole("heading", { name: "Formulario" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Salir" }));
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));
    expect(
      await screen.findByRole("heading", { name: "Destino" }),
    ).toBeInTheDocument();
  });

  it("cancela con Escape y permite volver a intentar la navegación", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter([
      { path: "/", element: <DirtyPage /> },
      { path: "/destino", element: <h1>Destino</h1> },
    ]);
    render(<RouterProvider router={router} />);
    await user.click(screen.getByRole("link", { name: "Salir" }));
    // Native Escape dispatches cancel; jsdom does not implement that default action.
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Salir" })).toHaveFocus();
    await user.click(screen.getByRole("link", { name: "Salir" }));
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));
    expect(await screen.findByRole("heading", { name: "Destino" })).toBeInTheDocument();
  });

  it("permite salir después del éxito sin desproteger el siguiente formulario", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter([
      { path: "/", element: <DirtyPage /> },
      { path: "/otro-formulario", element: <DirtyPage /> },
      { path: "/destino", element: <h1>Destino</h1> },
    ]);
    render(<RouterProvider router={router} />);
    await user.click(screen.getByRole("button", { name: "Guardar correctamente" }));
    expect(router.state.location.pathname).toBe("/otro-formulario");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Salir" }));
    expect(screen.getByRole("dialog")).toHaveAttribute("open");
    expect(router.state.location.pathname).toBe("/otro-formulario");
  });
});
