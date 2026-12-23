import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { CheckboxPillboxGroup } from "./CheckboxPillboxGroup";

function Example({ error }: { error?: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (value: string) => {
    setSelected((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  };

  return (
    <CheckboxPillboxGroup
      error={error}
      legend="Áreas de desarrollo"
      name="areas"
      options={[
        {
          value: "corporalidad",
          label: "Corporalidad",
          description: "Desarrollo físico y bienestar.",
          checked: selected.includes("corporalidad"),
          onChange: () => toggle("corporalidad"),
        },
        {
          value: "creatividad",
          label: "Creatividad",
          checked: selected.includes("creatividad"),
          onChange: () => toggle("creatividad"),
        },
      ]}
    />
  );
}

describe("CheckboxPillboxGroup", () => {
  it("allows selecting and deselecting independent options", async () => {
    const user = userEvent.setup();
    render(<Example />);

    const corporalidad = screen.getByRole("checkbox", { name: "Corporalidad" });
    const creatividad = screen.getByRole("checkbox", { name: "Creatividad" });

    await user.click(corporalidad);
    await user.click(creatividad);
    expect(corporalidad).toBeChecked();
    expect(creatividad).toBeChecked();

    await user.click(corporalidad);
    expect(corporalidad).not.toBeChecked();
    expect(creatividad).toBeChecked();
  });

  it("links the optional description and validation error to each option", () => {
    render(<Example error="Selecciona al menos un área." />);

    const corporalidad = screen.getByRole("checkbox", { name: "Corporalidad" });
    expect(corporalidad).toHaveAttribute(
      "aria-describedby",
      "areas-corporalidad-description areas-error",
    );
    expect(screen.getByText("Desarrollo físico y bienestar.")).toHaveAttribute(
      "id",
      "areas-corporalidad-description",
    );
    expect(screen.getByText("Selecciona al menos un área.")).toHaveAttribute(
      "id",
      "areas-error",
    );
  });
});
