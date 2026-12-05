import { useState } from 'react'
import { COLUMNS, PRIORITIES } from '../types'
import { LIMITS } from '../lib/validate'
import type { CardData, Priority, Status } from '../types'

interface Props {
  card: CardData | null
  initialStatus: Status
  assignees: string[]
  onSave: (data: Omit<CardData, 'id' | 'position'>) => void
  onDelete?: () => void
  onClose: () => void
}

export default function CardModal({ card, initialStatus, assignees, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(card?.title ?? '')
  const [assignee, setAssignee] = useState(card?.assignee ?? '')
  const [priority, setPriority] = useState<Priority>(card?.priority ?? 'Medium')
  const [dueDate, setDueDate] = useState(card?.dueDate ?? '')
  const [status, setStatus] = useState<Status>(card?.status ?? initialStatus)

  const dirty =
    title !== (card?.title ?? '') ||
    assignee !== (card?.assignee ?? '') ||
    priority !== (card?.priority ?? 'Medium') ||
    dueDate !== (card?.dueDate ?? '') ||
    status !== (card?.status ?? initialStatus)

  return (
    <div
      className="overlay"
      // Only dismiss on a backdrop click when nothing has been typed, so edits aren't lost by a stray click.
      onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}
    >
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ title: title.trim(), assignee: assignee.trim(), priority, dueDate, status })
        }}
      >
        <h2>{card ? 'Edit Card' : 'New Card'}</h2>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus maxLength={LIMITS.title} />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {COLUMNS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assignee <span className="optional">(optional)</span>
          <input value={assignee} onChange={(e) => setAssignee(e.target.value)} list="assignee-options" maxLength={LIMITS.assignee} />
          <datalist id="assignee-options">
            {assignees.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label>
          Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Due date <span className="optional">(optional)</span>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </label>
        <div className="actions">
          {onDelete && (
            <button type="button" className="btn danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
