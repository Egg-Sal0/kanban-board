import { useState } from 'react'
import type { CardData } from '../types'

interface Props {
  card: CardData
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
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

export default function Card({ card, onEdit, onDelete }: Props) {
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
      onClick={() => onEdit(card)}
    >
      <div className="card-top">
        <h3 title={card.title}>{card.title}</h3>
        <button
          className="icon-btn"
          aria-label={`Delete ${card.title}`}
          onClick={(e) => {
            e.stopPropagation()
            onDelete(card.id)
          }}
        >
          ×
        </button>
      </div>
      <div className="card-meta">
        <span className={`badge ${card.priority.toLowerCase()}`}>{card.priority}</span>
        <span className="assignee">{card.assignee || 'Unassigned'}</span>
      </div>
      <div className={`due${overdue ? ' overdue' : ''}${dueToday ? ' today' : ''}`}>
        Due: {formatDate(card.dueDate)}
        {overdue && <span className="chip overdue-chip">Overdue</span>}
        {dueToday && <span className="chip today-chip">Today</span>}
      </div>
    </article>
  )
}
