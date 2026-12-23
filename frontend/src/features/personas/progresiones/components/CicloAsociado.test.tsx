import { render, screen } from "@testing-library/react";

import { CicloAsociado } from "./CicloAsociado";

describe("CicloAsociado", () => {
  const ciclo = {
    id: 1,
    enfasis: "Vida al aire libre",
    fecha_inicio: "2026-03-01",
    fecha_termino: "2026-06-30",
  };

  it("identifies the associated cycle by its emphasis", () => {
    render(<CicloAsociado ciclo={ciclo} />);

    expect(screen.getByText("Vida al aire libre")).toBeInTheDocument();
  });

  it("uses a date label when the cycle has no emphasis", () => {
    render(<CicloAsociado ciclo={{ ...ciclo, enfasis: "" }} />);

    expect(screen.getByText(/Ciclo iniciado el/)).toBeInTheDocument();
  });

  it("explains automatic association in the form notice", () => {
    render(<CicloAsociado ciclo={ciclo} variant="notice" />);

    expect(screen.getByText("Ciclo activo:")).toBeInTheDocument();
    expect(screen.getByText(/se asociará automáticamente/i)).toBeInTheDocument();
  });

  it("explains when a progression will be saved without an active cycle", () => {
    render(<CicloAsociado variant="no-cycle" />);

    expect(screen.getByText("Sin ciclo asociado:")).toBeInTheDocument();
    expect(screen.getByText(/unidad no tiene un ciclo activo/i)).toBeInTheDocument();
  });
});
