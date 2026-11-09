import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { ProfileHeaderCard } from "./ProfileHeaderCard";

const content = { title: "Unidad Mapu", subtitle: "Rama Lobatos" };

describe("ProfileHeaderCard", () => {
  it("renders configured unit identity, indicators, actions and navigation", () => {
    render(<ProfileHeaderCard {...content} coverSrc="/cover.jpg" avatarSrc="/avatar.jpg" avatarAlt="Insignia Mapu"
      indicators={[{ id: "members", label: "Integrantes", value: 0 }, { id: "teams", label: "Subgrupos", value: 3 }]}
      actions={[{ href: "/edit", label: "Editar unidad" }, { href: "/remove", label: "Eliminar", variant: "danger" }]}
      navigation={[{ id: "about", href: "/about", label: "Resumen", current: true }, { id: "members", href: "/members", label: "Integrantes" }]} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(content.title);
    expect(screen.getByText(content.subtitle)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Insignia Mapu" })).toHaveAttribute("src", "/avatar.jpg");
    expect(document.querySelector('img[src="/cover.jpg"]')).toHaveAttribute("alt", "");
    expect(screen.getByText("Integrantes", { selector: "dt" }).nextElementSibling).toHaveTextContent("0");
    expect(screen.getByRole("link", { name: "Editar unidad" })).toHaveAttribute("href", "/edit");
    expect(screen.getByRole("link", { name: "Resumen" })).toHaveAttribute("aria-current", "page");
  });

  it("uses fallbacks then initials without retry loops", () => {
    render(<ProfileHeaderCard {...content} avatarSrc="/bad.png" avatarFallbackSrc="/default.png" avatarFallbackAlt="Avatar por defecto" coverSrc="/bad-cover.jpg" coverFallbackSrc="/default-cover.jpg" />);
    fireEvent.error(screen.getByRole("img", { name: content.title }));
    fireEvent.error(document.querySelector('img[src="/bad-cover.jpg"]')!);
    expect(screen.getByRole("img", { name: "Avatar por defecto" })).toHaveAttribute("src", "/default.png");
    fireEvent.error(screen.getByRole("img", { name: "Avatar por defecto" }));
    fireEvent.error(document.querySelector('img[src="/default-cover.jpg"]')!);
    expect(screen.getByRole("img", { name: content.title })).toHaveTextContent("UM");
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });

  it("supports button actions and internal navigation by keyboard", async () => {
    const onEdit = vi.fn(); const user = userEvent.setup();
    render(<MemoryRouter><Routes><Route path="/" element={<ProfileHeaderCard {...content}
      actions={[{ label: "Editar", onClick: onEdit }, { label: "No disponible", onClick: vi.fn(), disabled: true }]}
      navigation={[{ id: "detail", label: "Detalle", to: "/detail", current: true }]} />} />
      <Route path="/detail" element={<h1>Detalle de unidad</h1>} /></Routes></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "No disponible" })).toBeDisabled();
    await user.tab();
    expect(screen.getByRole("link", { name: "Detalle" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Detalle de unidad" })).toBeInTheDocument();
  });

  it("supports icon-only actions with an accessible name", () => {
    render(<ProfileHeaderCard {...content} actions={[{ label: "Eliminar unidad", href: "/delete", iconOnly: true, icon: <svg data-testid="delete" /> }]} />);
    expect(screen.getByRole("link", { name: "Eliminar unidad" })).toHaveAttribute("href", "/delete");
    expect(screen.getByTestId("delete").parentElement).toHaveAttribute("aria-hidden", "true");
  });
});
