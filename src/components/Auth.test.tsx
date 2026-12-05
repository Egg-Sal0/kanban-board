import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Auth from './Auth'
import { fakeSupabase } from '../test/fakeSupabase'

const email = () => screen.getByRole('textbox', { name: 'Email' })
const password = () => screen.getByLabelText(/^Password/)

describe('Auth: sign in', () => {
  it('signs in with trimmed credentials', async () => {
    const user = userEvent.setup()
    const spy = vi.spyOn(fakeSupabase.auth, 'signInWithPassword')
    const { email: goodEmail, password: goodPassword } = fakeSupabase.__credentials()
    render(<Auth />)
    await user.type(email(), `  ${goodEmail}  `)
    await user.type(password(), goodPassword)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(spy).toHaveBeenCalledWith({ email: goodEmail, password: goodPassword })
  })

  it('shows one generic message on failure, never revealing whether the account exists (security audit)', async () => {
    const user = userEvent.setup()
    render(<Auth />)
    await user.type(email(), 'nobody@example.com')
    await user.type(password(), 'wrong-password-1')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Email or password is incorrect.')
    expect(alert).not.toHaveTextContent(/no user|not found|invalid login/i)
  })

  it('disables the button and says so while signing in', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    vi.spyOn(fakeSupabase.auth, 'signInWithPassword').mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ data: { session: null }, error: { message: 'x' } }))),
    )
    render(<Auth />)
    await user.type(email(), 'a@b.co')
    await user.type(password(), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('button', { name: 'Please wait…' })).toBeDisabled()
    release()
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('uses the right autocomplete hints and limits for password managers', () => {
    render(<Auth />)
    expect(email()).toHaveAttribute('autocomplete', 'email')
    expect(email()).toHaveAttribute('type', 'email')
    expect(password()).toHaveAttribute('autocomplete', 'current-password')
    expect(password()).toHaveAttribute('minlength', '8')
    expect(password()).toHaveAttribute('maxlength', '72')
  })
})

describe('Auth: sign up', () => {
  async function toSignUp() {
    const user = userEvent.setup()
    render(<Auth />)
    await user.click(screen.getByRole('button', { name: 'No account? Sign up' }))
    return user
  }

  it('switches modes, with new-password autocomplete and a linked password hint (WCAG 3.3.2)', async () => {
    await toSignUp()
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeInTheDocument()
    expect(password()).toHaveAttribute('autocomplete', 'new-password')
    expect(password()).toHaveAccessibleDescription('At least 8 characters.')
  })

  it('tells the user to confirm their email (announced as a status, WCAG 4.1.3)', async () => {
    const user = await toSignUp()
    await user.type(email(), 'new@example.com')
    await user.type(password(), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign up' }))
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Check your email to confirm your account')
  })

  it('shows sign-up errors as an alert', async () => {
    const user = await toSignUp()
    await user.type(email(), 'taken@example.com')
    await user.type(password(), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign up' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('User already registered')
  })

  it('clears a previous message when switching modes', async () => {
    const user = userEvent.setup()
    render(<Auth />)
    await user.type(email(), 'nobody@example.com')
    await user.type(password(), 'wrong-password-1')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'No account? Sign up' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Auth: landing content and structure (SEO/GEO + accessibility audits)', () => {
  it('has one h1, a descriptive h2 section, a main landmark and a footer link', () => {
    render(<Auth />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Team Kanban Board')
    expect(screen.getByRole('heading', { level: 2, name: 'What it does' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Source code on GitHub' })
    expect(link).toHaveAttribute('href', 'https://github.com/Egg-Sal0/kanban-board')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('describes the product in plain words, and says cards are private', () => {
    render(<Auth />)
    expect(screen.getByText(/Four columns: Backlog, In Progress, In Review and Done/)).toBeInTheDocument()
    expect(screen.getByText(/each account sees only its own cards/i)).toBeInTheDocument()
    expect(screen.getByText('Your cards are private. Only you can see and change them.')).toBeInTheDocument()
  })
})
