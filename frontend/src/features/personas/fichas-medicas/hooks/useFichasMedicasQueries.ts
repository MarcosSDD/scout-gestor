import { useEffect, useState } from "react";
import { getFichaMedica, listFichasMedicas, type FichaMedica, type FichaMedicaListItem } from "../../../../api/saludApi";
import type { PaginatedMeta } from "../../../../api/types";

/** Medical data is intentionally not held in the shared React Query cache. */
export function useFichasMedicasList(beneficiarioId: number, page: number) {
  const key = `${beneficiarioId}:${page}`;
  const [state, setState] = useState<{ key: string; items: FichaMedicaListItem[]; meta: PaginatedMeta | null; loading: boolean; error: unknown }>({ key, items: [], meta: null, loading: true, error: null });
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (!beneficiarioId) return;
    const controller = new AbortController();
    listFichasMedicas(beneficiarioId, page, controller.signal)
      .then(({ data, meta }) => { if (!controller.signal.aborted) setState({ key, items: data, meta: meta ?? null, loading: false, error: null }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ key, items: [], meta: null, loading: false, error }); });
    return () => controller.abort();
  }, [beneficiarioId, page, revision, key]);
  const current = state.key === key ? state : { items: [], meta: null, loading: true, error: null };
  return { ...current, retry: () => retry((value) => value + 1) };
}

export function useFichaMedicaDetail(fichaId: number) {
  const [state, setState] = useState<{ id: number; data: FichaMedica | null; loading: boolean; error: unknown }>({ id: fichaId, data: null, loading: Boolean(fichaId), error: null });
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (!fichaId) return;
    const controller = new AbortController();
    getFichaMedica(fichaId, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setState({ id: fichaId, data, loading: false, error: null }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ id: fichaId, data: null, loading: false, error }); });
    return () => controller.abort();
  }, [fichaId, revision]);
  const current = state.id === fichaId ? state : { data: null, loading: Boolean(fichaId), error: null };
  return { ...current, retry: () => retry((value) => value + 1) };
}
