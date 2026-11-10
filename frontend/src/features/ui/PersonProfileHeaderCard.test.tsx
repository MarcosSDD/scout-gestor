import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { PersonProfileHeaderCard } from "./PersonProfileHeaderCard";

const content = { name: "Andrea Soto", role: "Beneficiaria" };

describe("PersonProfileHeaderCard", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterAll(() => vi.unstubAllGlobals());

  it("renders a configurable person identity, images, actions and section links", () => {
    render(
      <PersonProfileHeaderCard
        {...content}
        headingAs="h1"
        coverSrc="/cover.jpg"
        avatarSrc="/person.jpg"
        avatarAlt="Foto de Andrea Soto"
        actions={[{ href: "/edit", label: "Editar" }]}
        navigation={[
          { id: "about", href: "/about", label: "Acerca de", current: true },
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: content.name }),
    ).toBeInTheDocument();
    expect(screen.getByText(content.role)).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Foto de Andrea Soto" }),
    ).toHaveAttribute("src", "/person.jpg");
    expect(document.querySelector('img[src="/cover.jpg"]')).toHaveAttribute(
      "alt",
      "",
    );
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute(
      "href",
      "/edit",
    );
    expect(screen.getByRole("link", { name: "Acerca de" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("uses image fallbacks and finally accessible initials", () => {
    render(
      <PersonProfileHeaderCard
        {...content}
        avatarSrc="/bad.jpg"
        avatarFallbackSrc="/default.jpg"
        avatarFallbackAlt="Avatar por defecto"
        avatarShape="rounded"
      />,
    );
    fireEvent.error(screen.getByRole("img", { name: content.name }));
    expect(
      screen.getByRole("img", { name: "Avatar por defecto" }),
    ).toHaveAttribute("src", "/default.jpg");
    fireEvent.error(screen.getByRole("img", { name: "Avatar por defecto" }));
    expect(screen.getByRole("img", { name: content.name })).toHaveTextContent(
      "AS",
    );
  });

  it("opens an accessible overflow menu with explicit internal destinations", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PersonProfileHeaderCard
          {...content}
          overflowActions={[{ to: "/progress", label: "Ver progresiones" }]}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Más acciones" }));
    const action = screen.getByRole("menuitem", { name: "Ver progresiones" });
    expect(action).toHaveAttribute("href", "/progress");
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menu")).toHaveAttribute(
      "aria-activedescendant",
      action.id,
    );
  });

  it("closes the overflow menu with Escape and restores focus to its trigger", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PersonProfileHeaderCard
          {...content}
          overflowActions={[{ to: "/progress", label: "Ver progresiones" }]}
        />
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("button", { name: "Más acciones" });
    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
