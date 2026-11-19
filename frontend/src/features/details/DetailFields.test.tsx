import { FiUser } from "react-icons/fi";
import { render, screen } from "@testing-library/react";

import { DetailFields } from "./DetailFields";

describe("DetailFields", () => {
  it("renders semantic detail pairs with their optional decorative icons", () => {
    render(
      <DetailFields
        items={[
          { label: "Nombre", value: "Ana Rojas", icon: <FiUser /> },
          { label: "Miembro de comité", value: true },
          { label: "Correo", value: "" },
        ]}
      />,
    );

    expect(screen.getByText("Nombre").closest("dt")).not.toBeNull();
    expect(screen.getByText("Ana Rojas").tagName).toBe("DD");
    expect(screen.getByText("Sí").tagName).toBe("DD");
    expect(screen.queryByText("Correo")).not.toBeInTheDocument();
    expect(screen.getByText("Nombre").closest("dt")?.querySelector("span[aria-hidden='true']")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
