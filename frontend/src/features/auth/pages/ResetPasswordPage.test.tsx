import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'

import { ResetPasswordPage } from './ResetPasswordPage'
import { useResetPasswordMutation } from '../hooks/usePasswordResetMutations'
import { checkPasswordResetToken } from '../../../api/authApi'

vi.mock('../hooks/usePasswordResetMutations', () => ({ useResetPasswordMutation: vi.fn() }))
vi.mock('../../../api/authApi', () => ({ checkPasswordResetToken: vi.fn() }))

function renderPage(hash = '#token=one-time-token') {
  window.history.replaceState(null, '', `/reset-password${hash}`)
  return render(<MemoryRouter initialEntries={['/reset-password']}><ResetPasswordPage /></MemoryRouter>)
}

describe('ResetPasswordPage', () => {
  const mutateAsync = vi.fn()

  beforeEach(() => {
    mutateAsync.mockReset()
    vi.mocked(checkPasswordResetToken).mockReset()
    vi.mocked(checkPasswordResetToken).mockResolvedValue({ success: true, message: 'Token válido', data: { valid: true } })
    vi.mocked(useResetPasswordMutation).mockReturnValue({ isPending: false, mutateAsync } as never)
  })

  it('validates the hash token from memory and removes it from the URL', async () => {
    renderPage('#token=secret-token')

    expect(await screen.findByLabelText('Contraseña')).toBeInTheDocument()
    expect(checkPasswordResetToken).toHaveBeenCalledWith('secret-token')
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain('secret-token')
  })

  it('keeps the token in memory under StrictMode before removing the fragment', async () => {
    window.history.replaceState(null, '', '/reset-password#token=strict-token')
    render(<StrictMode><MemoryRouter initialEntries={['/reset-password']}><ResetPasswordPage /></MemoryRouter></StrictMode>)

    expect(await screen.findByLabelText('Contraseña')).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('hides the form and safely explains when a token has already been used', async () => {
    vi.mocked(checkPasswordResetToken).mockRejectedValue({ success: false })
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado.')
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Solicitar un nuevo correo' })).toHaveAttribute('href', '/forgot-password')
  })

  it('submits the in-memory token and confirms the successful reset', async () => {
    const user = userEvent.setup()
    mutateAsync.mockResolvedValue({ success: true })
    renderPage()

    await user.type(await screen.findByLabelText('Contraseña'), 'A-secure-password-123')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'A-secure-password-123')
    await user.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ token: 'one-time-token', password: 'A-secure-password-123', password_confirmation: 'A-secure-password-123' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Tu contraseña fue restablecida.')
  })

  it('keeps the form and announces reset errors', async () => {
    const user = userEvent.setup()
    mutateAsync.mockRejectedValue({ success: false, error: { code: 'invalid', message: 'El enlace no es válido o expiró', details: null, status: 400 } })
    renderPage()

    await user.type(await screen.findByLabelText('Contraseña'), 'A-secure-password-123')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'A-secure-password-123')
    await user.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El enlace no es válido o expiró')
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument()
  })
})
