import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { DetailFields } from "./DetailFields";
import { DetailState } from "./DetailState";
import { DetailView } from "./DetailView";

describe("detail primitives", () => {
  it("renders only supplied fields and expresses boolean values as text", () => {
    render(
      <DetailFields
        items={[
          { label: "Estado", value: true },
          { label: "Sin dato", value: "" },
          { label: "Teléfono", value: "123" },
        ]}
      />,
    );
    expect(
      screen.getByText("Estado", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent("Sí");
    expect(
      screen.getByText("Teléfono", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent("123");
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("keeps retry behavior for unexpected detail failures", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <MemoryRouter>
        <DetailState
          title="la ficha"
          isLoading={false}
          onRetry={onRetry}
          error={{
            success: false,
            error: {
              code: "server_error",
              message: "Intenta nuevamente",
              details: null,
              status: 500,
            },
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Intenta nuevamente");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("composes caller-owned media without knowing its domain", () => {
    render(
      <MemoryRouter>
        <DetailView
          title="Ficha"
          eyebrow="Detalle"
          backTo="/items"
          backLabel="elementos"
          items={[]}
          isLoading={false}
          error={null}
          onRetry={vi.fn()}
          media={<img src="/authorized-image.png" alt="Imagen autorizada" />}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("img", { name: "Imagen autorizada" })).toHaveAttribute(
      "src",
      "/authorized-image.png",
    );
  });
});
