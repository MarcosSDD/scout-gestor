import UsersIcon from "@heroicons/react/24/outline/UsersIcon";
import { render, screen } from "@testing-library/react";

import { KpiCard } from "./KpiCard";

describe("KpiCard", () => {
  it("preserves the label, value and detail with a decorative icon", () => {
    render(<KpiCard label="Miembros" value={14} detail="Beneficiarios y adultos activos" icon={<UsersIcon />} />);

    const card = screen.getByRole("article", { name: "Miembros" });
    expect(screen.getByText("14")).toHaveClass("kpi-card__value");
    expect(screen.getByText("Beneficiarios y adultos activos")).toBeInTheDocument();
    expect(card.querySelector("svg")?.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it.each(["primary", "success", "info", "warning"] as const)("supports the %s visual tone without changing data", (tone) => {
    render(<KpiCard label="Beneficiarios" value={10} detail="Beneficiarios activos del grupo" icon={<UsersIcon />} tone={tone} />);

    expect(screen.getByRole("article", { name: "Beneficiarios" })).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
  });

  it.each([
    [0, 0], [50, 50], [100, 100], [-10, 0], [120, 100],
  ])("exposes accessible progress for %s percent", (progress, expected) => {
    render(<KpiCard label="Formacion adultos" value={`${progress}%`} detail="Adultos con formacion registrada" icon={<UsersIcon />} progress={progress} />);

    const bar = screen.getByRole("progressbar", { name: "Formacion adultos" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", String(expected));
    expect(bar.firstElementChild).toHaveStyle({ width: `${expected}%` });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("does not expose invalid progress (%s)", (progress) => {
    render(<KpiCard label="Adultos" value={4} detail="Adultos activos" icon={<UsersIcon />} progress={progress} />);

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
