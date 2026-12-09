import { lazy, Suspense, type ReactNode } from "react";

export const LazyUnidadForm = lazy(async () => ({
  default: (await import("../../features/unidades/pages/UnidadFormPage"))
    .UnidadFormPage,
}));
export const LazySubgrupoForm = lazy(async () => ({
  default: (await import("../../features/unidades/pages/SubgrupoFormPage"))
    .SubgrupoFormPage,
}));
export const LazyMiembroForm = lazy(async () => ({
  default: (await import("../../features/unidades/pages/MiembroFormPage"))
    .MiembroFormPage,
}));
export const LazyAdultoRolForm = lazy(async () => ({
  default: (await import("../../features/unidades/pages/AdultoRolFormPage"))
    .AdultoRolFormPage,
}));
export const LazyCicloForm = lazy(async () => ({
  default: (await import("../../features/unidades/pages/CicloFormPage")).CicloFormPage,
}));

export function StructuralFormSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p role="status">Cargando formulario…</p>}>
      {children}
    </Suspense>
  );
}
