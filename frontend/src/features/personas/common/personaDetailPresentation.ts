import { createElement } from "react";
import {
  FiCalendar,
  FiCheckCircle,
  FiCreditCard,
  FiMail,
  FiMapPin,
  FiPhone,
  FiUser,
  FiUsers,
} from "react-icons/fi";

import type { DetailItem } from "../../../shared/details/DetailFields";

export function idFromParam(value?: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

export type PersonFields = {
  nombres?: string;
  nombre_social?: string | null;
  apellidos?: string;
  estado?: string;
  rut?: string;
  fecha_nacimiento?: string;
  sexo?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
};

export function personName(
  person: Pick<PersonFields, "nombres" | "nombre_social" | "apellidos">,
) {
  return (
    person.nombre_social?.trim() ||
    [person.nombres, person.apellidos].filter(Boolean).join(" ")
  );
}

export function personItems(person: PersonFields): DetailItem[] {
  const estado =
    person.estado === "PENDIENTE_CONFIRMACION"
      ? "Pendiente de confirmación"
      : person.estado === "ACTIVO"
        ? "Activo"
        : person.estado === "INACTIVO"
          ? "Inactivo"
          : person.estado;
  return [
    { label: "Nombre", value: personName(person), icon: createElement(FiUser) },
    { label: "Estado", value: estado, icon: createElement(FiCheckCircle) },
    { label: "RUT", value: person.rut, icon: createElement(FiCreditCard) },
    {
      label: "Nacimiento",
      value: person.fecha_nacimiento,
      icon: createElement(FiCalendar),
    },
    { label: "Sexo", value: person.sexo, icon: createElement(FiUsers) },
    {
      label: "Dirección",
      value: person.direccion,
      icon: createElement(FiMapPin),
    },
    { label: "Teléfono", value: person.telefono, icon: createElement(FiPhone) },
    { label: "Correo", value: person.email, icon: createElement(FiMail) },
  ];
}
