import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { GroupCard } from "./GroupCard";

const content = { title: "Grupo Los Robles", description: "Equipo de apoyo" };

describe("GroupCard", () => {
  it("renders configurable images, text, heading and custom class", () => {
    render(<GroupCard {...content} coverSrc="/cover.jpg" avatarSrc="/avatar.jpg"
      avatarAlt="Escudo Los Robles" headingAs="h2" className="custom-card" />);
    expect(screen.getByRole("article", { name: content.title })).toHaveClass("custom-card");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(content.title);
    expect(screen.getByText(content.description)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Escudo Los Robles" })).toHaveAttribute("src", "/avatar.jpg");
    expect(document.querySelector('img[src="/cover.jpg"]')).toHaveAttribute("alt", "");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders accessible external actions without requiring a router", () => {
    render(<GroupCard {...content}
      iconAction={{ href: "https://example.com/video", label: "Abrir videollamada", icon: <svg data-testid="video" /> }}
      primaryAction={{ href: "https://example.com/group", label: "Seguir grupo" }} />);
    expect(screen.getByRole("link", { name: "Abrir videollamada" })).toHaveAttribute("href", "https://example.com/video");
    expect(screen.getByRole("link", { name: "Seguir grupo" })).toHaveAttribute("href", "https://example.com/group");
    expect(screen.getByTestId("video").parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("supports keyboard navigation to an internal route", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Routes>
      <Route path="/" element={<GroupCard {...content} primaryAction={{ to: "/group", label: "Ver grupo" }} />} />
      <Route path="/group" element={<h1>Ficha del grupo</h1>} />
    </Routes></MemoryRouter>);
    await user.tab();
    expect(screen.getByRole("link", { name: "Ver grupo" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Ficha del grupo" })).toBeInTheDocument();
  });

  it("supports the icon action alone as an internal link", () => {
    render(<MemoryRouter><GroupCard {...content}
      iconAction={{ to: "/group", label: "Ver grupo", icon: <svg /> }} />
    </MemoryRouter>);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/group");
  });

  it("uses initials when the avatar is absent", () => {
    render(<GroupCard {...content} />);
    expect(screen.getByRole("img", { name: content.title })).toHaveTextContent("GL");
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });

  it("falls back on image failure and retries only when the source changes", () => {
    const { rerender } = render(<GroupCard {...content} coverSrc="/bad-cover.jpg" avatarSrc="/bad.jpg" />);
    fireEvent.error(screen.getByRole("img", { name: content.title }));
    fireEvent.error(document.querySelector('img[src="/bad-cover.jpg"]')!);
    expect(document.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: content.title })).toHaveTextContent("GL");
    rerender(<GroupCard {...content} coverSrc="/new-cover.jpg" avatarSrc="/new.jpg" />);
    expect(screen.getByRole("img", { name: content.title })).toHaveAttribute("src", "/new.jpg");
    expect(document.querySelector('img[src="/new-cover.jpg"]')).toBeInTheDocument();
  });

  it("keeps an explicitly decorative avatar hidden from assistive technology", () => {
    render(<GroupCard {...content} avatarAlt="" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
