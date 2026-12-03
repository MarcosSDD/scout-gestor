import { fireEvent, render, screen } from "@testing-library/react";

import { FilterForm, type ListFilter } from "./FilterForm";

const filters: ListFilter[] = [
  { name: "search", label: "Buscar", type: "search" },
  {
    name: "estado",
    label: "Estado",
    type: "select",
    emptyOption: "Todos los estados",
    options: [{ value: "ACTIVO", label: "Activo" }],
  },
];

describe("FilterForm", () => {
  it("submits existing field contracts and closes the panel", () => {
    const onSubmit = vi.fn();
    render(
      <FilterForm
        label="Filtros de ejemplo"
        filters={filters}
        params={{ estado: "ACTIVO" }}
        onSubmit={onSubmit}
      />,
    );

    const toggle = screen.getByRole("button", { name: /filtros.*1 activo/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Estado")).toHaveValue("ACTIVO");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "Lemu" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(onSubmit.mock.calls[0][0])).toEqual({
      search: "Lemu",
      estado: "ACTIVO",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("connects the disclosure control and changes its icon on toggle", () => {
    render(<FilterForm label="Filtros de ejemplo" filters={filters} params={{}} onSubmit={vi.fn()} />);

    const toggle = screen.getByRole("button", { name: "Filtros" });
    const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveAttribute("data-open", "false");
    const closedIcon = toggle.querySelector("svg")?.innerHTML;

    fireEvent.click(toggle);
    expect(panel).toHaveAttribute("data-open", "true");
    expect(toggle.querySelector("svg")?.innerHTML).not.toBe(closedIcon);
  });

  it("keeps controlled selects and their unavailable states", () => {
    const onChange = vi.fn();
    render(
      <FilterForm
        label="Filtros de ejemplo"
        filters={[
          {
            name: "unidad",
            label: "Unidad",
            type: "select",
            value: "4",
            onChange,
            loading: true,
            options: [{ value: "4", label: "Tropa" }],
          },
        ]}
        params={{}}
        onSubmit={vi.fn()}
      />,
    );

    const select = screen.getByLabelText("Unidad");
    expect(select).toHaveValue("4");
    expect(select).toBeDisabled();
    expect(screen.getByRole("option", { name: "Cargando unidad…" })).toBeInTheDocument();
  });

  it("does not render an empty filter card", () => {
    render(<FilterForm label="Filtros de ejemplo" filters={[]} params={{}} onSubmit={vi.fn()} />);
    expect(screen.queryByRole("form", { name: "Filtros de ejemplo" })).not.toBeInTheDocument();
  });
});
