import axios from "axios";

import type { ApiError } from "./types";

const DEFAULT_API_ERROR: ApiError = {
  success: false,
  error: {
    code: "network_or_unknown_error",
    message: "No fue posible completar la solicitud",
    details: null,
    status: null,
  },
};

function isApiErrorPayload(value: unknown): value is ApiError {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<ApiError> & { error?: unknown };
  const error = candidate.error as Partial<ApiError["error"]> | undefined;

  return (
    candidate.success === false &&
    !!error &&
    typeof error.code === "string" &&
    typeof error.message === "string"
  );
}

function normalizeApiError(error: ApiError): ApiError {
  return {
    ...error,
    error: { ...error.error, status: error.error.status ?? null },
  };
}

export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const payload = error.response?.data;

    if (isApiErrorPayload(payload)) {
      return {
        ...payload,
        error: { ...payload.error, status: error.response?.status ?? null },
      };
    }

    return {
      ...DEFAULT_API_ERROR,
      error: {
        ...DEFAULT_API_ERROR.error,
        status: error.response?.status ?? null,
        details: {
          status: error.response?.status ?? null,
          message: error.message,
        },
      },
    };
  }

  if (isApiErrorPayload(error)) {
    return normalizeApiError(error);
  }

  return {
    ...DEFAULT_API_ERROR,
    error: {
      ...DEFAULT_API_ERROR.error,
      status: null,
      details: error,
    },
  };
}

export type ApiErrorKind = "unauthorized" | "forbidden" | "not-found" | "other";

/** Maps both DRF envelopes and transport failures to one UI-level error state. */
export function getApiErrorKind(
  error: ApiError | null | undefined,
): ApiErrorKind {
  const status =
    error?.error.status ??
    (typeof error?.error.details === "object" &&
    error.error.details &&
    "status" in error.error.details &&
    typeof error.error.details.status === "number"
      ? error.error.details.status
      : null);
  if (
    status === 401 ||
    error?.error.code === "not_authenticated" ||
    error?.error.code === "authentication_failed"
  )
    return "unauthorized";
  if (status === 403 || error?.error.code === "permission_denied")
    return "forbidden";
  if (status === 404 || error?.error.code === "not_found") return "not-found";
  return "other";
}
