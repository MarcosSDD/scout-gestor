import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ResourceStateCard } from "./ResourceStateCard";

describe("ResourceStateCard", () => {
  it("renders caller-owned copy for a classified API error", () => {
    render(
      <ResourceStateCard
        eyebrow="Personas"
        title="No fue posible cargar personas"
        message="Intenta nuevamente."
        error={{
          success: false,
          error: {
            code: "permission_denied",
            message: "Forbidden",
            details: null,
            status: 403,
          },
        }}
        errorCopy={{
          forbidden: {
            title: "Acceso denegado",
            message: "No puedes consultar estas personas.",
          },
        }}
      />,
    );

    expect(screen.getByText("Personas")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Acceso denegado" })).toBeInTheDocument();
    expect(screen.getByText("No puedes consultar estas personas.")).toBeInTheDocument();
  });

  it("offers retry only for unclassified failures", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <ResourceStateCard
        eyebrow="Unidades"
        title="No fue posible cargar unidades"
        message="Intenta nuevamente."
        error={{
          success: false,
          error: {
            code: "server_error",
            message: "Failure",
            details: null,
            status: 500,
          },
        }}
        onRetry={onRetry}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
