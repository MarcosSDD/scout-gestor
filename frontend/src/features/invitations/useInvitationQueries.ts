import { useMutation, useQuery } from "@tanstack/react-query";
import { toApiError } from "../../api/errors";
import { confirmInvitation, updateInvitationPassword, type UpdateInvitationPasswordPayload } from "../../api/invitationsApi";

export function useInvitationConfirmationQuery(token: string) {
  return useQuery({
    queryKey: ["invitations", "confirm", token],
    queryFn: () => confirmInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useUpdateInvitationPasswordMutation(token: string) {
  return useMutation({
    mutationFn: async (payload: UpdateInvitationPasswordPayload) => {
      try { return await updateInvitationPassword(token, payload); }
      catch (error) { throw toApiError(error); }
    },
  });
}
