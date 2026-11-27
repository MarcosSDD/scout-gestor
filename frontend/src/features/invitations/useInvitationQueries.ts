import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toApiError } from "../../api/errors";
import { confirmInvitation, updateInvitationPassword, type UpdateInvitationPasswordPayload } from "../../api/invitationsApi";

export const invitationConfirmationQueryKey = (token: string) =>
  ["invitations", "confirm", token] as const;

export function useInvitationConfirmationQuery(token: string) {
  return useQuery({
    queryKey: invitationConfirmationQueryKey(token),
    queryFn: () => confirmInvitation(token),
    enabled: Boolean(token),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
  });
}

export function useUpdateInvitationPasswordMutation(token: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateInvitationPasswordPayload) => {
      try { return await updateInvitationPassword(token, payload); }
      catch (error) { throw toApiError(error); }
    },
    onSuccess: () => queryClient.invalidateQueries({
      queryKey: invitationConfirmationQueryKey(token),
    }),
  });
}
