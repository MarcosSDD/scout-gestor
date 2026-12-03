import { useMutation } from '@tanstack/react-query'

import { requestPasswordReset, resetPassword, type NewPasswordPayload } from '../../../api/authApi'
import { toApiError } from '../../../api/errors'

export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: async (email: string) => {
      try { return await requestPasswordReset(email) }
      catch (error) { throw toApiError(error) }
    },
  })
}

export function useResetPasswordMutation() {
  return useMutation({
    mutationFn: async ({ token, ...payload }: NewPasswordPayload & { token: string }) => {
      try { return await resetPassword(token, payload) }
      catch (error) { throw toApiError(error) }
    },
  })
}
