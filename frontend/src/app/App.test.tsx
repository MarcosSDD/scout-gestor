import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Outlet } from 'react-router-dom'
import App from './App'

import { useHealthQuery } from '../features/health/useHealthQuery'
import { AuthContext, type AuthContextValue } from '../features/auth/session/AuthContext'
import { renderWithQueryClient } from '../test/renderWithQueryClient'

vi.mock('../features/health/useHealthQuery', () => ({
  useHealthQuery: vi.fn(),
}))

vi.mock('../features/dashboard/DashboardPage', () => ({
  DashboardPage: () => <div>Dashboard inicial mock</div>,
}))

vi.mock('../features/grupos/GruposPage', () => ({
  GruposPage: () => <><h1>Grupos</h1><p>Grupos accesibles mock</p></>,
}))

vi.mock('../features/grupos/GrupoDetailPage', () => ({
  GrupoDetailPage: () => <><h1>Grupo detalle</h1><p>Estructura visible mock</p></>,
}))

vi.mock('../features/personas/PersonasLayout', () => ({
  PersonasLayout: ({ showSubnav = true }: { showSubnav?: boolean }) => (
    <>
      {showSubnav ? <nav aria-label="Tipos de personas">Subnavegación de personas</nav> : null}
      <Outlet />
    </>
  ),
}))
vi.mock('../features/personas/adultos/pages/AdultosPage', () => ({
  AdultosPage: () => <h1>Guías y Dirigentes</h1>,
}))
vi.mock('../features/personas/beneficiarios/pages/BeneficiariosPage', () => ({
  BeneficiariosPage: () => <h1>Beneficiarios</h1>,
}))
vi.mock('../features/personas/apoderados/pages/ApoderadosPage', () => ({
  ApoderadosPage: () => <h1>Apoderados</h1>,
}))
vi.mock('../features/personas/beneficiarios/pages/BeneficiarioDetailPage', () => ({
  BeneficiarioDetailPage: () => <h1>Ficha autorizada mock</h1>,
}))
vi.mock('../features/unidades/pages/UnidadesPage', () => ({ UnidadesPage: () => <h1>Unidades</h1> }))

const authUser = {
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
}

const adminUser = {
  ...authUser,
  is_staff: true,
  persona_id: 10,
}

function authValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'anonymous',
    user: null,
    isAuthenticated: false,
    login: vi.fn(),
    logout: vi.fn(),
    ...overrides,
  }
}

function withAuth(ui: ReactNode, value = authValue()) {
  return <AuthContext.Provider value={value}>{ui}</AuthContext.Provider>
}

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders app heading', () => {
    vi.mocked(useHealthQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useHealthQuery>)

    renderWithQueryClient(
      <MemoryRouter initialEntries={['/health']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'SCOUTS-GESTOR' })).toBeInTheDocument()
  })

  it('renders login page by default route', () => {
    renderWithQueryClient(
      withAuth(
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>,
      ),
    )

    expect(screen.getByRole('heading', { name: /ingresa/i })).toBeInTheDocument()
  })

  it('redirects session started route to authenticated app shell', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/sesion-iniciada']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: authUser, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('link', { name: 'We Lemu inicio' })).toBeInTheDocument()
    expect(screen.getByText('Dashboard inicial mock')).toBeInTheDocument()
  })

  it('renders dashboard route for authenticated users', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: adminUser, isAuthenticated: true }),
      ),
    )

    expect(screen.getByText('Dashboard inicial mock')).toBeInTheDocument()
    expect(screen.getByLabelText('Navegacion principal')).toBeInTheDocument()
  })

  it('redirects anonymous app access to login', () => {
    renderWithQueryClient(
      withAuth(
        <MemoryRouter initialEntries={['/app']}>
          <App />
        </MemoryRouter>,
      ),
    )

    expect(screen.getByRole('heading', { name: /ingresa/i })).toBeInTheDocument()
  })

  it.each([
    ['/app/formacion', 'Formacion', /modulo de formacion estara disponible proximamente/i],
    ['/app/perfil', 'Mi perfil', /informacion del usuario autenticado/i],
  ])('renders protected placeholder route %s', (path, heading, text) => {
    renderWithQueryClient(
      withAuth(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: adminUser, isAuthenticated: true }),
      ),
    )

    expect(path === '/app/perfil' ? screen.getByRole('status') : screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(path === '/app/perfil' ? screen.getByRole('status') : screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByLabelText('Navegacion principal')).toBeInTheDocument()
  })

  it('shows forbidden UX for staff direct access to the superuser-only groups route', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app/grupos']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: adminUser, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('heading', { name: '403' })).toBeInTheDocument()
  })

  it('redirects the people index to beneficiaries', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app/personas']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: adminUser, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('heading', { name: 'Beneficiarios' })).toBeInTheDocument()
  })

  it('keeps administrative people lists hidden from apoderado-only users', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app/personas']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: { ...authUser, persona_id: 8, is_apoderado: true }, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('heading', { name: '403' })).toBeInTheDocument()
  })

  it('allows an apoderado-only user to open a beneficiary link without exposing people navigation', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app/personas/beneficiarios/42']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: { ...authUser, persona_id: 8, is_apoderado: true }, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('heading', { name: 'Ficha autorizada mock' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /personas/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tipos de personas')).not.toBeInTheDocument()
  })

  it('renders an administrative beneficiary detail inside one application shell', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/app/personas/beneficiarios/42']}>
          <App />
        </MemoryRouter>,
        authValue({ status: 'authenticated', user: adminUser, isAuthenticated: true }),
      ),
    )

    expect(screen.getByRole('heading', { name: 'Ficha autorizada mock' })).toBeInTheDocument()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByLabelText('Tipos de personas')).toBeInTheDocument()
  })

  it('renders forbidden page', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/403']}>
          <App />
        </MemoryRouter>,
      ),
    )

    expect(screen.getByRole('heading', { name: '403' })).toBeInTheDocument()
    expect(screen.getByText(/no tienes permisos/i)).toBeInTheDocument()
  })

  it('renders not found page for unknown routes', () => {
    render(
      withAuth(
        <MemoryRouter initialEntries={['/ruta-inexistente']}>
          <App />
        </MemoryRouter>,
      ),
    )

    expect(screen.getByRole('heading', { name: '404' })).toBeInTheDocument()
    expect(screen.getByText(/no existe o fue movida/i)).toBeInTheDocument()
  })

  it('shows loading state while health query is pending', () => {
    vi.mocked(useHealthQuery).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useHealthQuery>)

    render(
      <MemoryRouter initialEntries={['/health']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Conectando con API...')
  })

  it('shows success data when health query resolves', () => {
    vi.mocked(useHealthQuery).mockReturnValue({
      data: {
        success: true,
        message: 'API healthy',
        data: { status: 'ok', version: 'v1' },
      },
      isLoading: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useHealthQuery>)

    render(
      <MemoryRouter initialEntries={['/health']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByText('API ok - v1')).toBeInTheDocument()
  })

  it('shows normalized error message when health query fails', () => {
    vi.mocked(useHealthQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: {
        error: {
          message: 'No fue posible completar la solicitud',
        },
      },
    } as unknown as ReturnType<typeof useHealthQuery>)

    render(
      <MemoryRouter initialEntries={['/health']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('No fue posible completar la solicitud')
  })
})
