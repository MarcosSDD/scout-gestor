import { keepPreviousData } from "@tanstack/react-query";

import { personaRequest } from "../personaRequest";

export function listQuery<T>(key: readonly unknown[], request: () => Promise<T>) {
  return {
    queryKey: key,
    placeholderData: keepPreviousData,
    queryFn: () => personaRequest(request),
  };
}

export function detailQuery<T>(key: readonly unknown[], request: () => Promise<T>) {
  return {
    queryKey: key,
    retry: (count: number, error: unknown) => {
      const status = (error as { error?: { status?: number | null } }).error
        ?.status;
      return status !== 401 && status !== 403 && status !== 404 && count < 2;
    },
    queryFn: () => personaRequest(request),
  };
}
