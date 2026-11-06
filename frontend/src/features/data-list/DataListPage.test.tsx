import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { DataListPage } from "./DataListPage";

const base = {
  eyebrow: "Organizacion", title: "Ejemplos", description: "Listado",
  items: [{ id: 4, nombre: "Ejemplo A" }], filters: [], params: {},
  isLoading: false, isError: false, error: null,
  onRetry: vi.fn(), onApplyFilters: vi.fn(), onPageChange: vi.fn(),
};

describe("DataListPage presentation", () => {
  it("preserves the default columns, card classes and detail link", () => {
    render(<MemoryRouter><DataListPage {...base}
      columns={[{ label: "Nombre", render: (item) => item.nombre }]}
      detailPath={(item) => `/ejemplos/${item.id}`} />
    </MemoryRouter>);
    expect(screen.getByText("Nombre")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver ficha de Ejemplo A" })).toHaveAttribute("href", "/ejemplos/4");
    expect(screen.getByRole("listitem")).toHaveClass("home-card", "data-list__item");
  });

  it("renders a custom item without legacy card wrappers and keeps pagination", () => {
    const onPageChange = vi.fn();
    render(<DataListPage {...base} listClassName="custom-grid"
      meta={{ count: 2, previous: null, next: "?page=2" }} onPageChange={onPageChange}
      renderItem={(item) => <article>{item.nombre}</article>} />);
    expect(screen.getByText("Ejemplo A").closest("article")).toBeInTheDocument();
    expect(screen.getByRole("listitem")).not.toHaveClass("home-card", "data-list__item");
    expect(screen.getByRole("list")).toHaveClass("data-list", "custom-grid");
    expect(screen.getByRole("list")).toHaveAttribute("aria-live", "polite");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it.each([
    [{ isLoading: true }, "Cargando ejemplos..."],
    [{ isError: true }, "No fue posible cargar ejemplos"],
    [{ items: [] }, "Sin ejemplos accesibles"],
  ])("keeps shared states for custom presentation: %s", (state, title) => {
    const renderItem = vi.fn(() => <article>Custom</article>);
    render(<DataListPage {...base} {...state} renderItem={renderItem} />);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(renderItem).not.toHaveBeenCalled();
  });
});
