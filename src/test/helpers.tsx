import { render, screen, within } from '@testing-library/react'
import BoardApp from '../BoardApp'
import { fakeSupabase, USER_1, type Row } from './fakeSupabase'

/** Render the signed-in board with some cards already in the (fake) database, and wait for them to load. */
export async function renderBoard(rows: Partial<Row>[] = []) {
  fakeSupabase.__signInAs(USER_1)
  fakeSupabase.__seed(rows)
  const utils = render(<BoardApp email={USER_1.email} />)
  if (rows.length) await screen.findByRole('button', { name: rows[0].title ?? 'Sample card' })
  else await screen.findByText(/No cards yet/)
  return utils
}

export const column = (label: string) => screen.getByRole('region', { name: new RegExp(`^${label}`) })
export const cardsIn = (label: string) =>
  within(column(label))
    .queryAllByRole('listitem')
    .map((li) => within(li).queryByRole('button', { name: (n) => !n.startsWith('Delete') })?.textContent ?? '')
    .filter(Boolean)
