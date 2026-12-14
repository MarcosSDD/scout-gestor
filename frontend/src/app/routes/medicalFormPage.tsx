import { lazy, Suspense, type ReactNode } from "react";

export const LazyFichaMedicaPage = lazy(() => import("../../features/personas/fichas-medicas/pages/FichaMedicaPage").then(({ FichaMedicaPage }) => ({ default: FichaMedicaPage })));

export function MedicalFormSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p role="status">Cargando ficha médica…</p>}>{children}</Suspense>;
}
