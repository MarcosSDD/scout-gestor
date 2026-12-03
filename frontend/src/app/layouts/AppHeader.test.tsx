import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { AuthUser } from '../../features/auth/authTypes'
import { AppHeader } from './AppHeader'

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 1,
    username: 'responsable1',
    email: 'resp1@scouts.cl',
    first_name: 'Ana',
    last_name: 'Rojas',
    is_staff: false,
    is_superuser: false,
    persona_id: null,
    responsable_grupo_ids: [],
    unidad_roles: [],
    is_apoderado: false,
    ...overrides,
  }
}

function renderHeader(authUser: AuthUser) {
  return render(
    <MemoryRouter>
      <AppHeader
        user={authUser}
        onMenuClick={vi.fn()}
        isMenuOpen={false}
        onSearchClick={vi.fn()}
        onRightPanelClick={vi.fn()}
      />
    </MemoryRouter>,
  )
}

describe('AppHeader', () => {
  it('hides groups from unidad users who are not superusers', () => {
    renderHeader(user({ unidad_roles: [{ unidad_id: 4, rol: 'ASISTENTE' }] }))

    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Unidades' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Grupos' })).not.toBeInTheDocument()
  })

  it('uses Persona data for the avatar without exposing the technical username', () => {
    renderHeader(user({
      persona_id: 9,
      username: 'pending-mQiAoEBu0uP0BaKnIydv0EO8gCCp01Ql',
      persona_nombre_completo: 'Pedro Estay',
    }))

    const avatar = screen.getByRole('link', { name: 'Perfil Pedro Estay' })
    expect(avatar).toHaveAttribute('href', '/app/perfil')
    expect(avatar).toHaveTextContent('PE')
    expect(avatar).not.toHaveAccessibleName(/pending-/i)
  })

  it('renders the common header controls for authenticated users', () => {
    renderHeader(user())

    expect(screen.getByRole('search')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Configuracion' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir busqueda' })).toBeInTheDocument()
  })
})
