import { render, screen } from "@testing-library/react";

import type { MedicalCoverage } from "../../api/dashboardApi";
import { MedicalCoverageCard } from "./MedicalCoverageCard";

const coverage: MedicalCoverage = {
  unidad: { id: 3, nombre: "Tropa" },
  total_beneficiarios_activos: 24,
  beneficiarios_con_ficha: 18,
  beneficiarios_sin_ficha: 6,
  porcentaje: 75,
};

describe("MedicalCoverageCard", () => {
  it("shows unit, counts and an accessible progress indicator", () => {
    render(<MedicalCoverageCard coverage={coverage} />);

    expect(screen.getByRole("article", { name: "Fichas médicas Unidad: Tropa" })).toBeInTheDocument();
    expect(screen.getByText("75 %")).toBeInTheDocument();
    expect(screen.getByText("18 de 24 beneficiarios con ficha")).toBeInTheDocument();
    expect(screen.getByText("6 pendientes")).toBeInTheDocument();
    const progress = screen.getByRole("progressbar", { name: "Cobertura de fichas médicas de Tropa" });
    expect(progress).toHaveAttribute("aria-valuenow", "75");
    expect(progress).toHaveAttribute("aria-valuemin", "0");
    expect(progress).toHaveAttribute("aria-valuemax", "100");
    expect(progress).toHaveAttribute("aria-valuetext", "75 %; 18 de 24 beneficiarios con ficha");
  });

  it("distinguishes an empty unit from zero coverage", () => {
    render(<MedicalCoverageCard coverage={{
      ...coverage, total_beneficiarios_activos: 0, beneficiarios_con_ficha: 0,
      beneficiarios_sin_ficha: 0, porcentaje: 0,
    }} />);

    expect(screen.getByText("Sin beneficiarios activos")).toBeInTheDocument();
    expect(screen.queryByText("0 %")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows zero percent when active beneficiaries have no records", () => {
    render(<MedicalCoverageCard coverage={{
      ...coverage, beneficiarios_con_ficha: 0, beneficiarios_sin_ficha: 24, porcentaje: 0,
    }} />);

    expect(screen.getByText("0 %")).toBeInTheDocument();
    expect(screen.getByText("24 pendientes")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("identifies complete coverage in text, not just color", () => {
    render(<MedicalCoverageCard coverage={{
      ...coverage, beneficiarios_con_ficha: 24, beneficiarios_sin_ficha: 0, porcentaje: 100,
    }} />);

    expect(screen.getByText("100 %")).toBeInTheDocument();
    expect(screen.getByText("Todos los beneficiarios tienen ficha")).toBeInTheDocument();
    expect(screen.queryByText("0 pendientes")).not.toBeInTheDocument();
  });

  it("formats fractional percentages for Spanish and singular pending counts", () => {
    render(<MedicalCoverageCard coverage={{
      ...coverage, total_beneficiarios_activos: 3, beneficiarios_con_ficha: 2,
      beneficiarios_sin_ficha: 1, porcentaje: 66.67,
    }} />);

    expect(screen.getByText("66,67 %")).toBeInTheDocument();
    expect(screen.getByText("1 pendiente")).toBeInTheDocument();
  });
});
