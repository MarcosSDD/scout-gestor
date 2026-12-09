import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { PersonCard } from "./PersonCard";

const content = { name: "Víctor González", role: "Dirigente de Unidad", href: "/persona" };

describe("PersonCard", () => {
  it("tries photo, default, then initials and resets both sources without looping", () => {
    const { rerender } = render(<PersonCard {...content} avatarSrc="/photo" avatarFallbackSrc="/default" fallbackAlt="Default" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img", { name: "Default" })).toHaveAttribute("src", "/default");
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img")).toHaveTextContent("VG");
    rerender(<PersonCard {...content} avatarSrc="/photo" avatarFallbackSrc="/new-default" />);
    expect(screen.getByRole("img")).toHaveAttribute("src", "/photo");
    rerender(<PersonCard {...content} avatarSrc="/same" avatarFallbackSrc="/same" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img")).toHaveTextContent("VG");
  });
  it("renders the configured content and accessible view action", () => {
    render(<PersonCard {...content} avatarSrc="/photo.png" avatarAlt="Retrato de Víctor" className="custom" />);
    expect(screen.getByRole("article", { name: content.name })).toHaveClass("custom");
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(content.name);
    expect(screen.getByText(content.role)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Retrato de Víctor" })).toHaveAttribute("src", "/photo.png");
    const link = screen.getByRole("link", { name: `Ver ficha de ${content.name}` });
    expect(link).toHaveTextContent("Ver");
    expect(link).toHaveAttribute("href", "/persona");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("marks an inactive card with the compact accessible indicator", () => {
    render(<PersonCard {...content} inactive />);
    expect(screen.getByRole("img", { name: "Inactivo" })).toHaveTextContent("🚫");
  });

  it("uses initials for missing photos and allows heading customization", () => {
    render(<PersonCard {...content} headingAs="h2" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(content.name);
    expect(screen.getByRole("img", { name: content.name })).toHaveTextContent("VG");
  });

  it("falls back on failure and resets when the source changes", () => {
    const { rerender } = render(<PersonCard {...content} avatarSrc="/missing.png" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img")).toHaveTextContent("VG");
    expect(document.querySelector("img")).not.toBeInTheDocument();
    rerender(<PersonCard {...content} avatarSrc="/new.png" />);
    expect(screen.getByRole("img")).toHaveAttribute("src", "/new.png");
  });

  it("navigates with keyboard through React Router", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Routes>
      <Route path="/" element={<PersonCard name={content.name} role={content.role} to="/detail" />} />
      <Route path="/detail" element={<h1>Ficha</h1>} />
    </Routes></MemoryRouter>);
    await user.tab();
    expect(screen.getByRole("link")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Ficha" })).toBeInTheDocument();
  });

  it("supports external links without a router", () => {
    render(<PersonCard {...content} href="https://example.com/person" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://example.com/person");
  });

  it("gives each instance a unique heading association", () => {
    render(<><PersonCard {...content} /><PersonCard {...content} name="Ana Pérez" /></>);
    const cards = screen.getAllByRole("article");
    expect(cards[0].getAttribute("aria-labelledby")).not.toBe(cards[1].getAttribute("aria-labelledby"));
    for (const card of cards) {
      expect(card.querySelector("h4")?.id).toBe(card.getAttribute("aria-labelledby"));
    }
  });

  it("preserves long names and roles without truncating content", () => {
    const name = "María Alejandra González Fernández de la Fuente";
    const role = "Responsable de actividades y acompañamiento de la unidad";
    render(<PersonCard name={name} role={role} href="/persona" />);
    expect(screen.getByRole("heading")).toHaveTextContent(name);
    expect(screen.getByText(role)).toBeInTheDocument();
  });
});
