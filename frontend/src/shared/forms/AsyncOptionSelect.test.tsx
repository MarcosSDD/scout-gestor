import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { AsyncOptionSelect } from "./AsyncOptionSelect";

vi.mock("react-select-async-paginate", () => ({
  AsyncPaginate: ({ inputId, isDisabled, onChange, loadOptions, value, menuPortalTarget, menuPosition }: {
    inputId: string;
    isDisabled: boolean;
    onChange: (option: { value: number; label: string }) => void;
    loadOptions: (
      search: string,
      loaded: unknown[],
      additional: { page: number },
    ) => Promise<unknown>;
    value: { value: number; label: string } | null;
    menuPortalTarget: HTMLElement;
    menuPosition: string;
  }) => {
    const [open, setOpen] = useState(false);
    return (
      <div data-menu-portal={menuPortalTarget?.tagName} data-menu-position={menuPosition}>
        <input
          id={inputId}
          disabled={isDisabled}
          onFocus={() => {
            setOpen(true);
            void loadOptions("", [], { page: 1 });
          }}
        />
        {value ? <output>{value.label}</output> : null}
        {open ? (
          <button type="button" onClick={() => onChange({ value: 2, label: "Ana Scout" })}>
            Ana Scout
          </button>
        ) : null}
      </div>
    );
  },
}));

describe("AsyncOptionSelect", () => {
  const loadPage = vi.fn().mockResolvedValue({
    options: [{ value: 2, label: "Ana Scout" }],
    hasMore: false,
  });

  it("associates its visible label and summary anchor with the combobox", () => {
    render(
      <AsyncOptionSelect
        name="adulto"
        label="Adulto"
        value={null}
        onChange={vi.fn()}
        loadPage={loadPage}
      />,
    );

    expect(screen.getByLabelText("Adulto")).toBeInTheDocument();
    expect(document.getElementById("adulto-field")).toBeInTheDocument();
    expect(document.querySelector("[data-menu-portal='BODY']")).toHaveAttribute(
      "data-menu-position",
      "fixed",
    );
  });

  it("loads options and returns the selected id", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <AsyncOptionSelect
        name="adulto"
        label="Adulto"
        value={null}
        onChange={onChange}
        loadPage={loadPage}
      />,
    );

    await user.click(screen.getByLabelText("Adulto"));
    await user.click(await screen.findByRole("button", { name: "Ana Scout" }));

    expect(loadPage).toHaveBeenCalledWith("", 1);
    expect(onChange).toHaveBeenCalledWith(2, {
      value: 2,
      label: "Ana Scout",
    });
  });

  it("shows a supplied initial option when the form already has its id", () => {
    render(
      <AsyncOptionSelect
        name="grupo"
        label="Grupo"
        value={7}
        onChange={vi.fn()}
        loadPage={loadPage}
        initialOption={{ value: 7, label: "Grupo We Lemu" }}
      />,
    );

    expect(screen.getByText("Grupo We Lemu")).toBeInTheDocument();
  });

  it("exposes validation errors accessibly", () => {
    render(
      <AsyncOptionSelect
        name="adulto"
        label="Adulto"
        value={null}
        onChange={vi.fn()}
        loadPage={loadPage}
        error="Selecciona un adulto."
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Selecciona un adulto.");
  });
});
