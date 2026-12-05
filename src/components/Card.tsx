import { useState } from 'react'
import { COLUMNS } from '../types'
import type { CardData, MoveAction } from '../types'

interface Props {
  card: CardData
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
  onMoveTo: (card: CardData, action: MoveAction) => void
}

function formatDate(d: string) {
  if (!d) return 'No due date'
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default function Card({ card, onEdit, onDelete, onMoveTo }: Props) {
  const [dragging, setDragging] = useState(false)
  const today = new Date().toLocaleDateString('en-CA')
  const open = card.status !== 'done' && Boolean(card.dueDate)
  const overdue = open && card.dueDate < today
  const dueToday = open && card.dueDate === today

  return (
    <article
      className={`card${dragging ? ' dragging' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', card.id)
        e.dataTransfer.effectAllowed = 'move'
        setDragging(true)
      }}
      onDragEnd={() => setDragging(false)}
      // Mouse users can click anywhere on the card; keyboard users activate the title button, whose click bubbles here.
      onClick={() => onEdit(card)}
    >
      <div className="card-top">
        <h3>
          <button type="button" className="card-open">
            {card.title}
          </button>
        </h3>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Delete ${card.title}`}
          onClick={(e) => {
            e.stopPropagation()
            onDelete(card.id)
          }}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div className="card-meta">
        <span className={`badge ${card.priority.toLowerCase()}`}>
          <span className="sr-only">Priority: </span>
          {card.priority}
        </span>
        <span className="assignee">{card.assignee || 'Unassigned'}</span>
      </div>
      <div className={`due${overdue ? ' overdue' : ''}${dueToday ? ' today' : ''}`}>
        Due: {formatDate(card.dueDate)}
        {overdue && <span className="chip overdue-chip">Overdue</span>}
        {dueToday && <span className="chip today-chip">Today</span>}
      </div>
      {/* Non-drag way to move a card (works with keyboard, screen readers and touch). */}
      <label className="card-move" onClick={(e) => e.stopPropagation()}>
        <span className="sr-only">Move {card.title}</span>
        <select
          value=""
          onChange={(e) => onMoveTo(card, e.target.value as MoveAction)}
          onClick={(e) => e.stopPropagation()}
        >
          <option value="" disabled>
            Move…
          </option>
          {COLUMNS.filter((c) => c.id !== card.status).map((c) => (
            <option key={c.id} value={c.id}>
              To {c.label}
            </option>
          ))}
          <option value="up">Up in column</option>
          <option value="down">Down in column</option>
        </select>
      </label>
    </article>
  )
}
