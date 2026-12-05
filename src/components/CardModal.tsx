import { useEffect, useRef, useState } from 'react'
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
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  // A native modal <dialog> traps focus, makes the page behind inert, and handles Escape.
  // On close we return focus to whatever opened it (or to the "+ Add Card" button if that card is gone).
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement as HTMLElement | null
    dialog.showModal()
    // Focus the first field once the dialog is actually open. (React's autoFocus runs while the dialog is still
    // closed, so it can't be relied on across browsers.)
    titleRef.current?.focus()
    return () => {
      dialog.close()
      if (opener && document.contains(opener)) opener.focus()
      else document.querySelector<HTMLElement>('[data-return-focus]')?.focus()
    }
  }, [])

  const dirty =
    title !== (card?.title ?? '') ||
    assignee !== (card?.assignee ?? '') ||
    priority !== (card?.priority ?? 'Medium') ||
    dueDate !== (card?.dueDate ?? '') ||
    status !== (card?.status ?? initialStatus)

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="card-modal-title"
      onCancel={(e) => {
        e.preventDefault() // we close it ourselves so React state stays in sync
        onClose()
      }}
      // Only dismiss on a backdrop click when nothing has been typed, so edits aren't lost by a stray click.
      onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ title: title.trim(), assignee: assignee.trim(), priority, dueDate, status })
        }}
      >
        <h2 id="card-modal-title">{card ? 'Edit Card' : 'New Card'}</h2>
        <label>
          <span>
            Title <span className="optional">(required)</span>
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            ref={titleRef}
            required
            maxLength={LIMITS.title}
            // "required" alone accepts spaces; the database rejects an empty title, so require a real character.
            pattern=".*\S.*"
            title="Enter a title (spaces alone don't count)"
          />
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
          <span>
            Assignee <span className="optional">(optional)</span>
          </span>
          <input
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            list="assignee-options"
            maxLength={LIMITS.assignee}
          />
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
          <span>
            Due date <span className="optional">(optional)</span>
          </span>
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
    </dialog>
  )
}
