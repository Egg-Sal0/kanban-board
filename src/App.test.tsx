import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { fakeSupabase, USER_1, USER_2, uuid } from './test/fakeSupabase'

const robotsMeta = () => document.head.querySelector('meta[name="robots"]')
const addCard = () => screen.findByRole('button', { name: '+ Add Card' })

describe('App: signed-out visitors (the only page crawlers can see)', () => {
  it('shows only the sign-in page, never the board', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Team Kanban Board' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Add Card' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Backlog/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sign out/ })).not.toBeInTheDocument()
  })

  it('shows a loading status while the session is being checked', () => {
    render(<App />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  })

  it('sets a descriptive page title and leaves the page indexable (SEO audit)', async () => {
    render(<App />)
    await screen.findByRole('heading', { level: 1 })
    expect(document.title).toBe('Team Kanban Board: a private, accessible kanban board')
    expect(robotsMeta()).toBeNull()
  })
})

describe('App: signing in and out', () => {
  it('signs in through the form and shows the board', async () => {
    const user = userEvent.setup()
    const { email, password } = fakeSupabase.__credentials()
    render(<App />)
    await user.type(await screen.findByRole('textbox', { name: 'Email' }), email)
    await user.type(screen.getByLabelText(/^Password/), password)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await addCard()).toBeInTheDocument()
  })

  it('shows the board for an existing session, with the page marked noindex', async () => {
    fakeSupabase.__signInAs(USER_1)
    render(<App />)
    await addCard()
    expect(document.title).toBe('Board · Team Kanban Board')
    expect(robotsMeta()).toHaveAttribute('content', 'noindex, nofollow')
    expect(screen.getByText(USER_1.email, { exact: false })).toBeInTheDocument()
  })

  it('signing out returns to the sign-in page and makes the page indexable again', async () => {
    const user = userEvent.setup()
    fakeSupabase.__signInAs(USER_1)
    render(<App />)
    await addCard()
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('textbox', { name: 'Email' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Add Card' })).not.toBeInTheDocument()
    expect(robotsMeta()).toBeNull()
    expect(document.title).toContain('private, accessible kanban board')
  })

  it('shows nothing of the previous person when a different account signs in (state is reset)', async () => {
    fakeSupabase.__seed([{ id: uuid(1), title: 'Mine' }], USER_1)
    fakeSupabase.__seed([{ id: uuid(2), title: 'Theirs' }], USER_2)
    fakeSupabase.__signInAs(USER_1)
    render(<App />)
    await screen.findByRole('button', { name: 'Mine' })
    act(() => fakeSupabase.__emitAuth({ user: USER_2 }))
    expect(await screen.findByRole('button', { name: 'Theirs' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mine' })).not.toBeInTheDocument()
  })
})

describe('App: damaged browser storage (regression: it used to crash the whole page)', () => {
  it.each([
    ['not JSON at all', '{this is not json'],
    ['a card with no title or priority', JSON.stringify([{ id: 'x' }, { title: 'No priority here' }])],
    ['the wrong type of data', JSON.stringify({ cards: 'nope' })],
    ['null entries', JSON.stringify([null, 5, 'text'])],
  ])('still shows the board when storage contains %s', async (_label, raw) => {
    localStorage.setItem('kanban-board-v1', raw)
    fakeSupabase.__signInAs(USER_1)
    render(<App />)
    expect(await addCard()).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('main')).toBeInTheDocument())
  })
})
