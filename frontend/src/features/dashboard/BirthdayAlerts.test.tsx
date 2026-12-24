import { render, screen, within } from "@testing-library/react";

import type { DashboardBirthdayAlert } from "../../api/dashboardApi";
import { BirthdayAlerts } from "./BirthdayAlerts";

const beneficiary: DashboardBirthdayAlert = {
  persona_id: 10,
  tipo: "BENEFICIARIO",
  rut: "11.111.111-1",
  nombres: "Sofi",
  apellidos: "Perez",
  fecha_nacimiento: "2012-07-15",
  cumpleanos: "2026-07-15",
  edad_cumple: 14,
  dias_restantes: 0,
  unidad: { id: 3, nombre: "Tropa" },
};

describe("BirthdayAlerts", () => {
  it("shows the empty state with its decorative cake icon and zero count", () => {
    render(<BirthdayAlerts alerts={[]} />);

    const card = screen.getByRole("article", { name: "Cumpleanos de la semana" });
    expect(within(card).getByText("No hay cumpleanos en los proximos 7 dias.")).toBeInTheDocument();
    expect(within(card).getByLabelText("0 cumpleaños próximos")).toHaveTextContent("0");
    expect(card.querySelector("svg")?.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(within(card).queryByRole("list")).not.toBeInTheDocument();
  });

  it("preserves beneficiary details and today's birthday", () => {
    render(<BirthdayAlerts alerts={[beneficiary]} />);

    expect(screen.getByText("Sofi Perez")).toBeInTheDocument();
    expect(screen.getByText("Hoy")).toBeInTheDocument();
    expect(screen.getByText("Beneficiario · cumple 14 anos · Tropa")).toBeInTheDocument();
    expect(screen.getByLabelText("1 cumpleaños próximo")).toHaveTextContent("1");
    expect(screen.queryByText(beneficiary.rut)).not.toBeInTheDocument();
  });

  it("keeps adult and beneficiary birthdays and day labels distinct", () => {
    render(<BirthdayAlerts alerts={[
      { ...beneficiary, dias_restantes: 1 },
      { ...beneficiary, tipo: "ADULTO", nombres: "Ana", apellidos: "Rojas", edad_cumple: 35, dias_restantes: 5, unidad: undefined },
    ]} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("1 dia")).toBeInTheDocument();
    expect(screen.getByText("5 dias")).toBeInTheDocument();
    expect(screen.getByText("Adulto · cumple 35 anos")).toBeInTheDocument();
    expect(screen.getByLabelText("2 cumpleaños próximos")).toHaveTextContent("2");
  });
});
