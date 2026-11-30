import { httpClient } from "./httpClient";
import type {
  LoginCredentials,
  LoginResponse,
  LogoutResponse,
  MeResponse,
  RefreshTokenResponse,
} from "../features/auth/authTypes";
import type { ApiSuccess } from './types'

export type NewPasswordPayload = {
  password: string
  password_confirmation: string
}
export type ChangePasswordPayload = NewPasswordPayload & { current_password: string }

export type PasswordResetTokenCheck = {
  valid: boolean
}

export async function login(
  credentials: LoginCredentials,
): Promise<LoginResponse> {
  const { data } = await httpClient.post<LoginResponse>(
    "/auth/token/",
    credentials,
  );
  return data;
}

export async function refreshToken(
  refresh: string,
): Promise<RefreshTokenResponse> {
  const { data } = await httpClient.post<RefreshTokenResponse>(
    "/auth/token/refresh/",
    { refresh },
  );
  return data;
}

export async function getMe(): Promise<MeResponse> {
  const { data } = await httpClient.get<MeResponse>("/auth/me/");
  return data;
}

export async function logout(refresh: string): Promise<LogoutResponse> {
  const { data } = await httpClient.post<LogoutResponse>("/auth/logout/", {
    refresh,
  });
  return data;
}

/** Always returns a generic response so accounts cannot be enumerated. */
export async function requestPasswordReset(email: string): Promise<ApiSuccess<unknown>> {
  const { data } = await httpClient.post<ApiSuccess<unknown>>('/auth/forgot-password/', { email })
  return data
}

/** Checks a reset token without retaining it outside the caller's memory. */
export async function checkPasswordResetToken(token: string): Promise<ApiSuccess<PasswordResetTokenCheck>> {
  const { data } = await httpClient.post<ApiSuccess<PasswordResetTokenCheck>>('/auth/reset-password/validate/', { token })
  return data
}

/** The reset token is supplied by the caller and is never stored by this module. */
export async function resetPassword(
  token: string,
  payload: NewPasswordPayload,
): Promise<ApiSuccess<unknown>> {
  const { data } = await httpClient.post<ApiSuccess<unknown>>('/auth/reset-password/', {
    ...payload,
    token,
  })
  return data
}

export async function changePassword(payload: ChangePasswordPayload): Promise<ApiSuccess<unknown>> {
  const { data } = await httpClient.post<ApiSuccess<unknown>>('/auth/change-password/', payload)
  return data
}
