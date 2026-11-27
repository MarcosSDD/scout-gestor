import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { confirmInvitation, updateInvitationPassword } from '../../api/invitationsApi'
import { createTestQueryClient } from '../../test/renderWithQueryClient'
import {
  invitationConfirmationQueryKey,
  useInvitationConfirmationQuery,
  useUpdateInvitationPasswordMutation,
} from './useInvitationQueries'

vi.mock('../../api/invitationsApi', () => ({
  confirmInvitation: vi.fn(),
  updateInvitationPassword: vi.fn(),
}))

const token = 'a'.repeat(64)

function InvitationProbe() {
  const confirmation = useInvitationConfirmationQuery(token)
  const update = useUpdateInvitationPasswordMutation(token)

  return (
    <>
      <p>{!confirmation.isError && confirmation.data?.data.valid ? 'valid' : 'unavailable'}</p>
      <button type="button" onClick={() => update.mutate({ password: 'password123', password_confirmation: 'password123' })}>Confirmar</button>
    </>
  )
}

describe('invitation confirmation query', () => {
  beforeEach(() => {
    vi.mocked(confirmInvitation).mockReset()
    vi.mocked(updateInvitationPassword).mockReset()
  })

  it('invalidates the status after confirmation and refetches it when the link is reopened', async () => {
    const queryClient = createTestQueryClient()
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(confirmInvitation)
      .mockResolvedValueOnce({ success: true, message: 'Invitación válida', data: { valid: true, expires_at: '2026-11-27T12:00:00Z' } })
      .mockRejectedValueOnce(new Error('used invitation'))
      .mockRejectedValueOnce(new Error('used invitation'))
    vi.mocked(updateInvitationPassword).mockResolvedValue({ success: true, message: 'Cuenta confirmada', data: {} })

    const { unmount } = render(
      <QueryClientProvider client={queryClient}><InvitationProbe /></QueryClientProvider>,
    )

    expect(await screen.findByText('valid')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: invitationConfirmationQueryKey(token) }))
    await waitFor(() => expect(confirmInvitation).toHaveBeenCalledTimes(2))
    unmount()

    render(<QueryClientProvider client={queryClient}><InvitationProbe /></QueryClientProvider>)

    await waitFor(() => expect(confirmInvitation).toHaveBeenCalledTimes(3))
    expect(await screen.findByText('unavailable')).toBeInTheDocument()
  })
})
