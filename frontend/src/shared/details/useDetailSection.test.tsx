import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { useDetailSection } from "./useDetailSection";

const ids = ["informacion", "asignaciones"] as const;

function Example() {
  const section = useDetailSection(ids, "informacion");
  const information = section.link("informacion");
  const assignments = section.link("asignaciones");
  return <>
    <a href={information.href} onClick={information.onClick} aria-current={information.current || undefined}>Información</a>
    <a href={assignments.href} onClick={assignments.onClick} aria-current={assignments.current || undefined}>Asignaciones</a>
    <section id={section.current} tabIndex={-1}>Panel {section.current}</section>
  </>;
}

describe("useDetailSection", () => {
  it("uses a valid hash and focuses the selected panel after navigation", () => {
    render(<MemoryRouter initialEntries={["/ficha#informacion"]}><Example /></MemoryRouter>);

    expect(screen.getByText("Panel informacion")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Asignaciones" }));

    expect(screen.getByText("Panel asignaciones")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Asignaciones" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByText("Panel asignaciones")).toHaveFocus();
  });

  it("falls back to information for an invalid hash", () => {
    render(<MemoryRouter initialEntries={["/ficha#inexistente"]}><Example /></MemoryRouter>);
    expect(screen.getByText("Panel informacion")).toBeInTheDocument();
  });
});
