import { FiInfo } from "react-icons/fi";

import { StructuralFormPage } from "./StructuralFormPage";

export function StructuralState({ message }: { message: string }) {
  return (
    <StructuralFormPage title="Gestión estructural" icon={<FiInfo />}>
      <p role="alert">{message}</p>
    </StructuralFormPage>
  );
}
