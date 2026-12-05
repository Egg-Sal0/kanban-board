import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import BoardApp from './BoardApp'
import { fakeSupabase, USER_1, USER_2, uuid } from './test/fakeSupabase'
import { cardsIn, column, renderBoard } from './test/helpers'

const ABC = [
  { id: uuid(1), title: 'Alpha', assignee: 'Sam', priority: 'High', due_date: '2030-01-15' },
  { id: uuid(2), title: 'Beta', assignee: 'Alex', priority: 'Low' },
  { id: uuid(3), title: 'Gamma', assignee: 'Sam', priority: 'Medium' },
]

// Region names look like "Backlog 3 cards". jsdom collapses the space inside the visually-hidden " cards" span,
// so match whitespace loosely; real browsers keep it.
const colName = (label: string, n: number) => new RegExp(`^${label}\\s*${n}\\s*cards?$`)
const addCard = () => screen.getByRole('button', { name: '+ Add Card' })
const titleField = () => screen.getByRole('textbox', { name: /^Title/ })
const moveMenu = (title: string) => screen.getByRole('combobox', { name: new RegExp(`Move ${title}`) })
const lastCall = (op: 'insert' | 'update' | 'delete') => {
  const calls = fakeSupabase.__calls(op)
  return calls[calls.length - 1]
}

/** Simulate dropping a dragged card on a column. (jsdom has no layout, so clientY decides the drop position.) */
function dropOn(target: Element, cardId: string, clientY = 0) {
  const dataTransfer = { setData: vi.fn(), getData: () => cardId, effectAllowed: 'move', dropEffect: 'move' }
  for (const make of [createEvent.dragOver, createEvent.drop]) {
    const event = make(target, { dataTransfer })
    Object.defineProperty(event, 'clientY', { value: clientY })
    fireEvent(target, event)
  }
}

describe('Creating cards', () => {
  it('shows a welcome message on an empty board', async () => {
    await renderBoard([])
    expect(screen.getByText(/No cards yet/)).toBeInTheDocument()
    expect(cardsIn('Backlog')).toEqual([])
    expect(within(column('Backlog')).getByText(/No cards/)).toBeInTheDocument()
  })

  it('creates a card with only a title: it lands in Backlog and is saved with exactly the right fields', async () => {
    const user = userEvent.setup()
    await renderBoard([])
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), 'Write tests')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('button', { name: 'Write tests' })).toBeInTheDocument()
    expect(cardsIn('Backlog')).toEqual(['Write tests'])
    expect(screen.queryByText(/No cards yet/)).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Security regression: the client sends no created_by / user_id. The database sets the owner itself.
    expect(lastCall('insert')?.payload).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: 'Write tests',
      assignee: '',
      priority: 'Medium',
      due_date: null,
      status: 'backlog',
      position: 1,
    })
    expect(fakeSupabase.__rows()).toEqual([expect.objectContaining({ title: 'Write tests', created_by: USER_1.id })])
    expect(screen.getByText('Added “Write tests” to Backlog.')).toBeInTheDocument() // screen-reader announcement
  })

  it('saves every field the user fills in', async () => {
    const user = userEvent.setup()
    await renderBoard([])
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), 'Ship v2')
    await user.type(screen.getByRole('combobox', { name: /Assignee/ }), 'Riley')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '2031-02-03' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Ship v2' })
    expect(fakeSupabase.__rows()[0]).toMatchObject({ title: 'Ship v2', assignee: 'Riley', priority: 'High', due_date: '2031-02-03' })
  })

  it("opening a column's own '+ Add card' button preselects that column", async () => {
    const user = userEvent.setup()
    await renderBoard([])
    await user.click(screen.getByRole('button', { name: /Add card\s*to\s*In Review/ }))
    await screen.findByRole('dialog')
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('in-review')
    await user.type(titleField(), 'Needs a look')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Needs a look' })
    expect(cardsIn('In Review')).toEqual(['Needs a look'])
    expect(lastCall('insert')?.payload).toMatchObject({ status: 'in-review' })
  })

  it('puts a new card after the existing ones', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), 'Delta')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Delta' })
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'])
    expect(lastCall('insert')?.payload).toMatchObject({ position: 4 })
  })

  it('refuses a title made only of spaces (regression: the database rejected the empty title after the card appeared)', async () => {
    const user = userEvent.setup()
    await renderBoard([])
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), '    ')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(fakeSupabase.__calls('insert')).toHaveLength(0)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a plain error and removes the card again when the database rejects it, without leaking internals', async () => {
    const user = userEvent.setup()
    await renderBoard([])
    fakeSupabase.__failNext('insert', 'secret internal detail: relation cards_pkey')
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), 'Will fail')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't create the card.")
    expect(alert).not.toHaveTextContent(/secret internal detail|cards_pkey/)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Will fail' })).not.toBeInTheDocument()) // re-synced
    expect(fakeSupabase.__rows()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Editing cards', () => {
  it('opens the editor with the card’s current values', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    expect(screen.getByRole('dialog', { name: 'Edit Card' })).toBeInTheDocument()
    expect(titleField()).toHaveValue('Alpha')
    expect(screen.getByRole('combobox', { name: /Assignee/ })).toHaveValue('Sam')
    expect(screen.getByRole('combobox', { name: 'Priority' })).toHaveValue('High')
    expect(screen.getByLabelText(/Due date/)).toHaveValue('2030-01-15')
  })

  it('saves edits to the screen and the database, and never touches the card’s position', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    await user.clear(titleField())
    await user.type(titleField(), 'Alpha v2')
    await user.clear(screen.getByRole('combobox', { name: /Assignee/ }))
    await user.type(screen.getByRole('combobox', { name: /Assignee/ }), 'Riley')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'Low')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('button', { name: 'Alpha v2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Alpha' })).not.toBeInTheDocument()
    expect(cardsIn('Backlog')).toEqual(['Alpha v2', 'Beta', 'Gamma']) // same spot
    const edited = screen.getByRole('button', { name: 'Alpha v2' }).closest('article') as HTMLElement
    expect(within(edited).getByText('Riley')).toBeInTheDocument()

    const call = lastCall('update')
    expect(call?.filter).toEqual({ column: 'id', value: uuid(1) })
    expect(call?.payload).toEqual({ title: 'Alpha v2', assignee: 'Riley', priority: 'Low', due_date: '2030-01-15', status: 'backlog' })
    expect(call?.payload).not.toHaveProperty('position')
    expect(call?.payload).not.toHaveProperty('created_by')
    expect(fakeSupabase.__rows().find((r) => r.id === uuid(1))).toMatchObject({ title: 'Alpha v2', assignee: 'Riley', priority: 'Low' })
    expect(screen.getByText('Saved “Alpha v2”.')).toBeInTheDocument()
  })

  it('lets the due date be removed (stored as null)', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(lastCall('update')?.payload).toMatchObject({ due_date: null }))
    expect(fakeSupabase.__rows().find((r) => r.id === uuid(1))?.due_date).toBeNull()
    const alpha = screen.getByRole('button', { name: 'Alpha' }).closest('article') as HTMLElement
    expect(within(alpha).getByText(/No due date/)).toBeInTheDocument()
  })

  it('moves the card to another column when the status is changed in the editor', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Beta' }))
    await screen.findByRole('dialog')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'done')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(cardsIn('Done')).toEqual(['Beta']))
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Gamma'])
    expect(lastCall('update')?.payload).toMatchObject({ status: 'done' })
  })

  it('discards changes on Cancel', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    await user.type(titleField(), ' CHANGED')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Alpha' })).toBeInTheDocument()
    expect(fakeSupabase.__calls('update')).toHaveLength(0)
  })

  it('returns keyboard focus to the card after closing the editor', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Alpha' })).toHaveFocus()
  })

  it('reverts the screen when the database rejects an edit', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    fakeSupabase.__failNext('update')
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    await user.clear(titleField())
    await user.type(titleField(), 'Nope')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your changes.")
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alpha' })).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Nope' })).not.toBeInTheDocument()
  })
})

describe('Deleting cards', () => {
  it('deletes a card from the screen and the database, and offers Undo', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))

    expect(cardsIn('Backlog')).toEqual(['Beta', 'Gamma'])
    expect(lastCall('delete')?.filter).toEqual({ column: 'id', value: uuid(1) })
    expect(fakeSupabase.__rows().map((r) => r.title)).toEqual(['Beta', 'Gamma'])
    const toast = screen.getByRole('status')
    expect(toast).toHaveTextContent('Deleted “Alpha”')
    expect(within(toast).getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('moves keyboard focus to "+ Add Card" instead of stranding it on the page (regression)', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))
    expect(addCard()).toHaveFocus()
  })

  it('Undo brings the card back to its original spot with the same id', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma']))
    expect(lastCall('insert')?.payload).toMatchObject({ id: uuid(1), title: 'Alpha', position: 1 })
    expect(fakeSupabase.__rows().map((r) => r.title).sort()).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(screen.queryByText(/^Deleted/)).not.toBeInTheDocument()
    expect(screen.getByText('Restored “Alpha”.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alpha' })).toHaveFocus())
  })

  it('deletes from inside the editor too', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Beta' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Gamma'])
    expect(lastCall('delete')?.filter).toEqual({ column: 'id', value: uuid(2) })
    expect(addCard()).toHaveFocus() // the card the editor was opened from no longer exists
  })

  it('puts the card back if the database refuses the delete', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    fakeSupabase.__failNext('delete')
    await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete the card.")
    await waitFor(() => expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma']))
  })

  describe('the Undo toast timing (WCAG 2.2.1: enough time for keyboard and screen-reader users)', () => {
    async function deleteWithFakeTimers() {
      await renderBoard(ABC)
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      fireEvent.click(screen.getByRole('button', { name: 'Delete Alpha' }))
      return screen.getByRole('status')
    }
    const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

    it('stays for 15 seconds, then disappears', async () => {
      await deleteWithFakeTimers()
      advance(14_000)
      expect(screen.getByRole('status')).toBeInTheDocument()
      advance(1_100)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('pauses while hovered and restarts when the pointer leaves', async () => {
      const toast = await deleteWithFakeTimers()
      fireEvent.mouseEnter(toast)
      advance(120_000)
      expect(screen.getByRole('status')).toBeInTheDocument()
      fireEvent.mouseLeave(toast)
      advance(15_100)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('pauses while it has keyboard focus, and Escape dismisses it and returns focus to "+ Add Card"', async () => {
      await deleteWithFakeTimers()
      const undo = screen.getByRole('button', { name: 'Undo' })
      act(() => undo.focus())
      advance(120_000)
      expect(screen.getByRole('status')).toBeInTheDocument()
      fireEvent.keyDown(undo, { key: 'Escape' })
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(addCard()).toHaveFocus()
    })
  })
})

describe('Moving cards', () => {
  it('moves a card to another column with the Move menu, saving status and position', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.selectOptions(moveMenu('Beta'), 'done')

    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Gamma'])
    expect(cardsIn('Done')).toEqual(['Beta'])
    expect(lastCall('update')).toEqual({ op: 'update', payload: { status: 'done', position: 4 }, filter: { column: 'id', value: uuid(2) } })
    expect(fakeSupabase.__rows().find((r) => r.id === uuid(2))?.status).toBe('done')
    expect(screen.getByText('Moved “Beta” to Done: position 1 of 1.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Beta' })).toHaveFocus()) // focus follows the card
  })

  it('moves a card up within its column', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.selectOptions(moveMenu('Gamma'), 'up')
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Gamma', 'Beta'])
    expect(lastCall('update')?.payload).toEqual({ status: 'backlog', position: 1.5 })
    expect(screen.getByText('Moved “Gamma” up: position 2 of 3 in Backlog.')).toBeInTheDocument()
  })

  it('moves a card down within its column', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.selectOptions(moveMenu('Alpha'), 'down')
    expect(cardsIn('Backlog')).toEqual(['Beta', 'Alpha', 'Gamma'])
    expect(lastCall('update')?.payload).toEqual({ status: 'backlog', position: 2.5 })
    expect(screen.getByText('Moved “Alpha” down: position 2 of 3 in Backlog.')).toBeInTheDocument()
  })

  it('says so, and changes nothing, when a card is already at the top or bottom', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.selectOptions(moveMenu('Alpha'), 'up')
    expect(screen.getByText('“Alpha” is already at the top of Backlog.')).toBeInTheDocument()
    await user.selectOptions(moveMenu('Gamma'), 'down')
    expect(screen.getByText('“Gamma” is already at the bottom of Backlog.')).toBeInTheDocument()
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(fakeSupabase.__calls('update')).toHaveLength(0)
  })

  it('keeps the new order after a reload', async () => {
    const user = userEvent.setup()
    const { unmount } = await renderBoard(ABC)
    await user.selectOptions(moveMenu('Gamma'), 'up')
    await user.selectOptions(moveMenu('Alpha'), 'done')
    unmount()
    render(<BoardApp email={USER_1.email} />)
    await screen.findByRole('button', { name: 'Gamma' })
    expect(cardsIn('Backlog')).toEqual(['Gamma', 'Beta'])
    expect(cardsIn('Done')).toEqual(['Alpha'])
  })

  it('moves a card when it is dragged onto another column', async () => {
    await renderBoard(ABC)
    dropOn(column('In Review'), uuid(1))
    await waitFor(() => expect(cardsIn('In Review')).toEqual(['Alpha']))
    expect(cardsIn('Backlog')).toEqual(['Beta', 'Gamma'])
    expect(lastCall('update')?.payload).toMatchObject({ status: 'in-review' })
  })

  it('drops a dragged card at the spot it was dropped on', async () => {
    await renderBoard(ABC)
    dropOn(column('Backlog'), uuid(3), -1) // above the first card
    await waitFor(() => expect(cardsIn('Backlog')).toEqual(['Gamma', 'Alpha', 'Beta']))
    expect(lastCall('update')?.payload).toEqual({ status: 'backlog', position: 0 })
  })

  it('moves it back if the database refuses the move', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    fakeSupabase.__failNext('update')
    await user.selectOptions(moveMenu('Beta'), 'done')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't move the card.")
    await waitFor(() => expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma']))
    expect(cardsIn('Done')).toEqual([])
  })

  it('shows column counts that follow the cards', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    expect(screen.getByRole('region', { name: colName('Backlog', 3) })).toBeInTheDocument()
    await user.selectOptions(moveMenu('Gamma'), 'done')
    expect(screen.getByRole('region', { name: colName('Backlog', 2) })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: colName('Done', 1) })).toBeInTheDocument()
  })
})

describe('Search and filters', () => {
  it('searches titles and assignees without touching the database', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.type(screen.getByRole('searchbox', { name: /Search cards/ }), 'alp')
    expect(cardsIn('Backlog')).toEqual(['Alpha'])
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'alex')
    expect(cardsIn('Backlog')).toEqual(['Beta'])
    expect(fakeSupabase.__calls('update')).toHaveLength(0)
    expect(fakeSupabase.__calls('delete')).toHaveLength(0)
  })

  it('filters by assignee and by priority, and combines them', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    const assignee = screen.getByRole('combobox', { name: 'Filter by assignee' })
    expect(within(assignee).getAllByRole('option').map((o) => o.textContent)).toEqual(['All assignees', 'Alex', 'Sam'])
    await user.selectOptions(assignee, 'Sam')
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Gamma'])
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by priority' }), 'High')
    expect(cardsIn('Backlog')).toEqual(['Alpha'])
  })

  it('"Clear filters" appears only while filtering and restores every card', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'zzz')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('shows "No matching cards" in every column when nothing matches', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getAllByText('No matching cards')).toHaveLength(4)
  })

  it('announces how many cards match to screen readers (WCAG 4.1.3)', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.type(screen.getByRole('searchbox'), 'alp')
    expect(await screen.findByText('1 of 3 cards shown.', undefined, { timeout: 3000 })).toBeInTheDocument()
  })
})

describe('Cards saved in the browser before sign-in', () => {
  const stored = [
    { id: uuid(10), title: 'Old A', priority: 'High', status: 'done', dueDate: '2029-05-05' },
    { id: uuid(11), title: 'Old B' },
    { id: 'bad-id-only' },
    'junk',
    null,
  ]

  it('offers to import only the usable ones', async () => {
    localStorage.setItem('kanban-board-v1', JSON.stringify(stored))
    await renderBoard([])
    expect(screen.getByText(/Found 2 card\(s\) saved in this browser/)).toBeInTheDocument()
  })

  it('imports them as new cards in the account, then clears the browser copy', async () => {
    const user = userEvent.setup()
    localStorage.setItem('kanban-board-v1', JSON.stringify(stored))
    await renderBoard([])
    const banner = screen.getByText(/Found 2 card\(s\)/).parentElement as HTMLElement
    await user.click(within(banner).getByRole('button', { name: 'Import' }))

    expect(await screen.findByRole('button', { name: 'Old A' })).toBeInTheDocument()
    expect(cardsIn('Done')).toEqual(['Old A'])
    expect(cardsIn('Backlog')).toEqual(['Old B'])
    expect(fakeSupabase.__rows().map((r) => r.id)).not.toContain(uuid(10)) // fresh ids, never reused
    expect(localStorage.getItem('kanban-board-v1')).toBeNull()
    expect(screen.queryByText(/Found 2 card/)).not.toBeInTheDocument()
  })

  it('"Not now" hides the offer but keeps the browser copy', async () => {
    const user = userEvent.setup()
    localStorage.setItem('kanban-board-v1', JSON.stringify(stored))
    await renderBoard([])
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/Found 2 card/)).not.toBeInTheDocument()
    expect(localStorage.getItem('kanban-board-v1')).not.toBeNull()
    expect(fakeSupabase.__calls('insert')).toHaveLength(0)
  })

  it('ignores completely broken browser data without crashing (regression)', async () => {
    localStorage.setItem('kanban-board-v1', '{this is not json')
    await renderBoard([])
    expect(screen.queryByText(/Found \d+ card/)).not.toBeInTheDocument()
  })
})

describe('Import and export', () => {
  function chooseFile(contents: string, size?: number) {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File([contents], 'board.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => contents }) // jsdom's File has no text()
    if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
    fireEvent.change(input, { target: { files: [file] } })
  }
  const importable = JSON.stringify([
    { id: uuid(70), title: 'Imported one', priority: 'High' },
    { id: uuid(71), title: 'Imported two', status: 'done' },
    { id: uuid(72), title: '' },
    'junk',
  ])

  it('adds only the valid cards from a file, with new ids, and never deletes what is already there', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await renderBoard(ABC)
    chooseFile(importable)
    expect(await screen.findByRole('button', { name: 'Imported one' })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledWith('Add 2 card(s) from this file to your board?')
    expect(cardsIn('Backlog')).toEqual(['Alpha', 'Beta', 'Gamma', 'Imported one'])
    expect(cardsIn('Done')).toEqual(['Imported two'])
    expect(fakeSupabase.__rows().map((r) => r.id)).not.toContain(uuid(70))
    expect(fakeSupabase.__calls('delete')).toHaveLength(0) // regression: import used to REPLACE the board
  })

  it('imports nothing if the user declines the confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderBoard(ABC)
    chooseFile(importable)
    await waitFor(() => expect(window.confirm).toHaveBeenCalled())
    expect(fakeSupabase.__calls('insert')).toHaveLength(0)
  })

  it('rejects a file that is not a board backup', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await renderBoard(ABC)
    chooseFile('{definitely not json')
    await waitFor(() => expect(alert).toHaveBeenCalledWith("That file doesn't contain any usable cards."))
    expect(fakeSupabase.__calls('insert')).toHaveLength(0)
  })

  it('rejects an oversized file before reading it', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await renderBoard(ABC)
    chooseFile(importable, 5_000_000)
    await waitFor(() => expect(alert).toHaveBeenCalledWith('That file is too large to be a board backup.'))
    expect(fakeSupabase.__calls('insert')).toHaveLength(0)
  })

  it('asks before downloading a backup, because it contains names (privacy)', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:test')
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderBoard(ABC)
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('assignee names'))
    expect(createObjectURL).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(createObjectURL).toHaveBeenCalledTimes(1)
  })

  it('disables Export when there is nothing to export', async () => {
    await renderBoard([])
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
  })
})

describe('Privacy and security behaviour', () => {
  it("never shows another person's cards", async () => {
    fakeSupabase.__seed([{ id: uuid(90), title: 'Private to user two' }], USER_2)
    await renderBoard(ABC)
    expect(screen.queryByRole('button', { name: 'Private to user two' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: colName('Backlog', 3) })).toBeInTheDocument()
  })

  it('every write the app makes stays inside the allowed columns (no owner or id forging)', async () => {
    const user = userEvent.setup()
    await renderBoard(ABC)
    await user.click(addCard())
    await screen.findByRole('dialog')
    await user.type(titleField(), 'Audit me')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Audit me' })
    await user.click(screen.getByRole('button', { name: 'Alpha' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.selectOptions(moveMenu('Beta'), 'done')
    await user.click(screen.getByRole('button', { name: 'Delete Gamma' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))

    const allowed = ['id', 'title', 'assignee', 'priority', 'due_date', 'status', 'position']
    const writes = (['insert', 'update', 'delete'] as const).flatMap((op) => fakeSupabase.__calls(op))
    expect(writes.length).toBeGreaterThanOrEqual(5)
    for (const write of writes) {
      const payloads = Array.isArray(write.payload) ? write.payload : write.payload ? [write.payload] : []
      for (const p of payloads) for (const key of Object.keys(p as object)) expect(allowed).toContain(key)
      if (write.filter) expect(write.filter.column).toBe('id') // always by id, never "everything"
    }
    expect(fakeSupabase.__calls('delete').every((c) => c.filter)).toBe(true) // a delete with no filter would wipe the table
  })
})

describe('Board structure for assistive technology (accessibility audit)', () => {
  it('has a skip link that targets the board landmark', async () => {
    await renderBoard(ABC)
    expect(screen.getByRole('link', { name: 'Skip to board' })).toHaveAttribute('href', '#board')
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'board')
    expect(main).toHaveAttribute('tabindex', '-1')
  })

  it('names every column region and lists its cards', async () => {
    await renderBoard(ABC)
    for (const label of ['Backlog', 'In Progress', 'In Review', 'Done']) expect(column(label)).toBeInTheDocument()
    expect(within(column('Backlog')).getByRole('list')).toBeInTheDocument()
    expect(within(column('Backlog')).getAllByRole('listitem')).toHaveLength(3)
  })

  it('labels the toolbar controls and shows who is signed in', async () => {
    await renderBoard(ABC)
    expect(screen.getByRole('searchbox', { name: /Search cards/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Filter by assignee' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Filter by priority' })).toBeInTheDocument()
    expect(screen.getByText('Signed in as', { exact: false })).toHaveClass('sr-only')
    expect(screen.getByText(USER_1.email, { exact: false })).toBeInTheDocument()
  })

  it('has a polite live region for announcements', async () => {
    await renderBoard(ABC)
    const live = document.querySelector('[aria-live="polite"]')
    expect(live).toHaveAttribute('aria-atomic', 'true')
    expect(live).toHaveClass('sr-only')
  })

  it('gives each column an add button that names the column', async () => {
    await renderBoard(ABC)
    for (const label of ['Backlog', 'In Progress', 'In Review', 'Done'])
      expect(within(column(label)).getByRole('button', { name: new RegExp(`Add card\\s*to\\s*${label}`) })).toBeInTheDocument()
  })
})
