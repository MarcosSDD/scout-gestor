import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { ForgotPasswordPage } from './ForgotPasswordPage'
import { useForgotPasswordMutation } from '../hooks/usePasswordResetMutations'

vi.mock('../hooks/usePasswordResetMutations', () => ({ useForgotPasswordMutation: vi.fn() }))

describe('ForgotPasswordPage', () => {
  const mutateAsync = vi.fn()

  beforeEach(() => {
    mutateAsync.mockReset()
    vi.mocked(useForgotPasswordMutation).mockReturnValue({ isPending: false, mutateAsync } as never)
  })

  it('always displays the generic success confirmation after requesting instructions', async () => {
    const user = userEvent.setup()
    mutateAsync.mockResolvedValue({ success: true })
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)

    await user.type(screen.getByLabelText('Correo electrónico'), 'persona@scouts.cl')
    await user.click(screen.getByRole('button', { name: 'Enviar instrucciones' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('persona@scouts.cl'))
    expect(await screen.findByRole('status')).toHaveTextContent('Si existe una cuenta asociada a este correo')
    expect(screen.getByRole('link', { name: 'Volver al inicio de sesión' })).toHaveAttribute('href', '/login')
  })
})
