import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { BackLink } from "./BackLink";

describe("BackLink", () => {
  it("navigates to an explicit internal destination with the Font Awesome icon hidden", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Routes>
      <Route path="/" element={<BackLink to="/groups" label="Volver a grupos" className="placed" />} />
      <Route path="/groups" element={<h1>Grupos</h1>} />
    </Routes></MemoryRouter>);
    const link = screen.getByRole("link", { name: "Volver a grupos" });
    expect(link).toHaveClass("placed");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    await user.tab();
    expect(link).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Grupos" })).toBeInTheDocument();
  });

  it("uses the default label and supports a non-submitting confirmation trigger", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<form><BackLink onClick={onClick} /></form>);
    const button = screen.getByRole("button", { name: "Volver" });
    expect(button).toHaveAttribute("type", "button");
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
