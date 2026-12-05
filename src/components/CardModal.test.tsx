import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import CardModal from './CardModal'
import type { CardData } from '../types'

const existing: CardData = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Fix login bug',
  assignee: 'Sam',
  priority: 'High',
  dueDate: '2030-05-01',
  status: 'in-review',
  position: 1,
}

function setup(card: CardData | null = null, extra: { assignees?: string[]; onDelete?: () => void } = {}) {
  const props = { onSave: vi.fn(), onClose: vi.fn(), onDelete: extra.onDelete }
  render(<CardModal card={card} initialStatus="backlog" assignees={extra.assignees ?? []} {...props} />)
  return props
}

describe('CardModal: creating', () => {
  it('opens as a modal dialog with an accessible name', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'New Card' })
    expect(dialog).toHaveAttribute('open')
  })

  it('starts empty, in the column it was opened from, with Medium priority', () => {
    setup()
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('backlog')
    expect(screen.getByRole('combobox', { name: 'Priority' })).toHaveValue('Medium')
  })

  it('focuses the title field first', () => {
    setup()
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveFocus()
  })

  it('saves trimmed values with just a title (assignee and due date are optional)', async () => {
    const user = userEvent.setup()
    const { onSave } = setup()
    await user.type(screen.getByRole('textbox', { name: /^Title/ }), '  Plan sprint  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ title: 'Plan sprint', assignee: '', priority: 'Medium', dueDate: '', status: 'backlog' })
  })

  it('refuses a title made only of spaces (regression: it produced an empty-title card the database rejects)', async () => {
    const user = userEvent.setup()
    const { onSave } = setup()
    await user.type(screen.getByRole('textbox', { name: /^Title/ }), '     ')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('refuses an empty title', async () => {
    const user = userEvent.setup()
    const { onSave } = setup()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('marks required and optional fields, and limits field length to match the database', () => {
    setup()
    expect(screen.getByText('(required)')).toBeInTheDocument()
    expect(screen.getAllByText('(optional)')).toHaveLength(2)
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveAttribute('maxlength', '200')
    expect(screen.getByRole('combobox', { name: /Assignee/ })).toHaveAttribute('maxlength', '100')
  })

  it('suggests assignees already on the board', () => {
    setup(null, { assignees: ['Alex', 'Sam'] })
    const list = document.getElementById('assignee-options')
    expect([...(list?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))).toEqual(['Alex', 'Sam'])
  })
})

describe('CardModal: editing', () => {
  it('pre-fills every field and offers Delete', () => {
    setup(existing, { onDelete: vi.fn() })
    expect(screen.getByRole('dialog', { name: 'Edit Card' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveValue('Fix login bug')
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('in-review')
    expect(screen.getByRole('combobox', { name: 'Priority' })).toHaveValue('High')
    expect(screen.getByDisplayValue('2030-05-01')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('has no Delete button when creating', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('saves changes, including moving the card to another column', async () => {
    const user = userEvent.setup()
    const { onSave } = setup(existing)
    await user.clear(screen.getByRole('textbox', { name: /^Title/ }))
    await user.type(screen.getByRole('textbox', { name: /^Title/ }), 'Fix signup bug')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'done')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fix signup bug', status: 'done', priority: 'High' }))
  })

  it('lets the due date be cleared', async () => {
    const user = userEvent.setup()
    const { onSave } = setup(existing)
    fireEvent.change(screen.getByDisplayValue('2030-05-01'), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ dueDate: '' }))
  })

  it('calls onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    setup(existing, { onDelete })
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})

describe('CardModal: closing (WCAG 2.4.3 focus handling + no accidental data loss)', () => {
  it('closes on Cancel and on Escape (the native dialog "cancel" event)', async () => {
    const user = userEvent.setup()
    const { onClose } = setup(existing)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    const cancel = new Event('cancel', { cancelable: true })
    screen.getByRole('dialog').dispatchEvent(cancel)
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(cancel.defaultPrevented).toBe(true) // React stays in charge of closing it
  })

  it('closes on a backdrop click when nothing has changed', () => {
    const { onClose } = setup(existing)
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ignores a stray backdrop click once the user has typed something (regression: edits were lost)', async () => {
    const user = userEvent.setup()
    const { onClose } = setup(existing)
    await user.type(screen.getByRole('textbox', { name: /^Title/ }), '!')
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not treat a click inside the dialog as a backdrop click', () => {
    const { onClose } = setup(existing)
    fireEvent.mouseDown(screen.getByRole('textbox', { name: /^Title/ }))
    expect(onClose).not.toHaveBeenCalled()
  })

  function Harness({ withFallback = false }: { withFallback?: boolean }) {
    const [open, setOpen] = useState(false)
    const [gone, setGone] = useState(false)
    return (
      <>
        {!gone && <button onClick={() => setOpen(true)}>Open editor</button>}
        {withFallback && <button data-return-focus>Add Card</button>}
        {open && (
          <CardModal
            card={existing}
            initialStatus="backlog"
            assignees={[]}
            onSave={() => {}}
            onClose={() => setOpen(false)}
            onDelete={() => {
              setGone(true)
              setOpen(false)
            }}
          />
        )}
      </>
    )
  }

  it('returns keyboard focus to the control that opened it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open editor' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open editor' })).toHaveFocus()
  })

  it('falls back to the "+ Add Card" button when the opener no longer exists (e.g. the card was deleted)', async () => {
    const user = userEvent.setup()
    render(<Harness withFallback />)
    await user.click(screen.getByRole('button', { name: 'Open editor' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('button', { name: 'Add Card' })).toHaveFocus()
  })
})
