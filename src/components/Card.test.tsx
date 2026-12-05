import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Card from './Card'
import type { CardData } from '../types'

const base: CardData = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Write release notes',
  assignee: 'Sam',
  priority: 'High',
  dueDate: '',
  status: 'in-progress',
  position: 1,
}

function setup(card: Partial<CardData> = {}) {
  const props = { onEdit: vi.fn(), onDelete: vi.fn(), onMoveTo: vi.fn() }
  render(<Card card={{ ...base, ...card }} {...props} />)
  return props
}

// "yyyy-mm-dd" in local time, like the app uses
const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toLocaleDateString('en-CA')
}

describe('Card: what it shows', () => {
  it('shows title, priority, assignee and a friendly due date', () => {
    setup({ dueDate: '2030-01-15' })
    expect(screen.getByRole('button', { name: 'Write release notes' })).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByText('Sam')).toBeInTheDocument()
    expect(screen.getByText(/Due: Jan 15, 2030/)).toBeInTheDocument()
  })

  it('falls back gracefully for missing assignee and due date', () => {
    setup({ assignee: '', dueDate: '' })
    expect(screen.getByText('Unassigned')).toBeInTheDocument()
    expect(screen.getByText(/No due date/)).toBeInTheDocument()
  })

  it('flags overdue and due-today cards with text, not just color (WCAG 1.4.1)', () => {
    const { unmount } = render(<Card card={{ ...base, dueDate: day(-3) }} onEdit={vi.fn()} onDelete={vi.fn()} onMoveTo={vi.fn()} />)
    expect(screen.getByText('Overdue')).toBeInTheDocument()
    unmount()
    render(<Card card={{ ...base, dueDate: day(0) }} onEdit={vi.fn()} onDelete={vi.fn()} onMoveTo={vi.fn()} />)
    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument()
  })

  it('never shows overdue for a finished card', () => {
    setup({ status: 'done', dueDate: day(-10) })
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument()
  })
})

describe('Card: accessibility regressions (WCAG 2.1.1, 4.1.2, 1.3.1, 2.5.7)', () => {
  it('has a real button for the title, inside a heading, so keyboard users can open the card', () => {
    setup()
    const heading = screen.getByRole('heading', { level: 3 })
    expect(within(heading).getByRole('button', { name: 'Write release notes' })).toBeInTheDocument()
  })

  it('opens the editor from the keyboard (Enter) and from a mouse click anywhere on the card', async () => {
    const user = userEvent.setup()
    const { onEdit } = setup()
    screen.getByRole('button', { name: 'Write release notes' }).focus()
    await user.keyboard('{Enter}')
    expect(onEdit).toHaveBeenCalledTimes(1)
    await user.click(screen.getByText('Sam'))
    expect(onEdit).toHaveBeenCalledTimes(2)
    expect(onEdit).toHaveBeenLastCalledWith(expect.objectContaining({ id: base.id }))
  })

  it('names the delete button after the card and hides the decorative ×', () => {
    setup()
    const del = screen.getByRole('button', { name: 'Delete Write release notes' })
    expect(del.querySelector('[aria-hidden="true"]')).toHaveTextContent('×')
  })

  it('deleting does not also open the editor', async () => {
    const user = userEvent.setup()
    const { onDelete, onEdit } = setup()
    await user.click(screen.getByRole('button', { name: 'Delete Write release notes' }))
    expect(onDelete).toHaveBeenCalledWith(base.id)
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('gives the priority badge a text label for screen readers', () => {
    setup({ priority: 'Low' })
    expect(screen.getByText('Priority:', { exact: false })).toHaveClass('sr-only')
  })

  it('offers a non-drag way to move the card, labelled with its title', () => {
    setup()
    const select = screen.getByRole('combobox', { name: /Move Write release notes/ })
    const options = within(select).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Move…', 'To Backlog', 'To In Review', 'To Done', 'Up in column', 'Down in column'])
    expect(options).not.toContain('To In Progress') // not its own column
  })

  it('reports the chosen move without opening the editor', async () => {
    const user = userEvent.setup()
    const { onMoveTo, onEdit } = setup()
    await user.selectOptions(screen.getByRole('combobox', { name: /Move/ }), 'done')
    expect(onMoveTo).toHaveBeenCalledWith(expect.objectContaining({ id: base.id }), 'done')
    await user.selectOptions(screen.getByRole('combobox', { name: /Move/ }), 'up')
    expect(onMoveTo).toHaveBeenLastCalledWith(expect.objectContaining({ id: base.id }), 'up')
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('is draggable for mouse users and dims while dragging', () => {
    setup()
    const article = screen.getByRole('article')
    expect(article).toHaveAttribute('draggable', 'true')
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(article, { dataTransfer })
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', base.id)
    expect(article).toHaveClass('dragging')
    fireEvent.dragEnd(article)
    expect(article).not.toHaveClass('dragging')
  })
})
