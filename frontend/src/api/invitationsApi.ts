import { httpClient } from "./httpClient";
import type { ApiSuccess } from "./types";

export type InvitationConfirmation = {
  valid: boolean;
  expires_at: string;
};
export type UpdateInvitationPasswordPayload = {
  password: string;
  password_confirmation: string;
};

export const confirmInvitation = async (token: string) => {
  const { data } = await httpClient.get<ApiSuccess<InvitationConfirmation>>(
    `/auth/confirm/${encodeURIComponent(token)}/`,
  );
  return data;
};

export const updateInvitationPassword = async (
  token: string,
  payload: UpdateInvitationPasswordPayload,
) => {
  const { data } = await httpClient.post<ApiSuccess<unknown>>(
    "/auth/update-password/",
    { ...payload, token },
  );
  return data;
};
