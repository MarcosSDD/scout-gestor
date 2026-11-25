import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { DropzoneFileInput } from "./DropzoneFileInput";

function Example() {
  const [file, setFile] = useState<File>();
  return (
    <DropzoneFileInput
      name="documento"
      label="Documento"
      accept={{ "application/pdf": [".pdf"] }}
      maxSize={5 * 1024 * 1024}
      file={file}
      onFileChange={setFile}
      hint="PDF de hasta 5 MB."
    />
  );
}

describe("DropzoneFileInput", () => {
  it("selects and removes a file through the keyboard-accessible picker", async () => {
    const user = userEvent.setup();
    render(<Example />);
    const file = new File(["%PDF-1.4"], "certificado.pdf", { type: "application/pdf" });

    await user.upload(screen.getByLabelText("Documento"), file);

    expect(await screen.findByText("certificado.pdf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar certificado.pdf" }));
    expect(screen.queryByText("certificado.pdf")).not.toBeInTheDocument();
  });

  it("reports rejected files without accepting them", async () => {
    render(<Example />);
    const file = new File(["not a pdf"], "nota.txt", { type: "text/plain" });

    fireEvent.drop(screen.getByText(/Arrastra un archivo/).parentElement!, {
      dataTransfer: { files: [file], items: [{ kind: "file", type: file.type, getAsFile: () => file }], types: ["Files"] },
    });

    expect(await screen.findByText("El tipo de archivo no está permitido.")).toBeInTheDocument();
    expect(screen.queryByText("nota.txt")).not.toBeInTheDocument();
  });
});
