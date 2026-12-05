import { useRef, useState } from 'react'
import type { CardData, MoveAction, Status } from '../types'
import Card from './Card'

interface Props {
  id: Status
  label: string
  cards: CardData[]
  filtering: boolean
  onMove: (id: string, status: Status, beforeId: string | null) => void
  onMoveTo: (card: CardData, action: MoveAction) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
  onAdd: (status: Status) => void
}

export default function Column({ id, label, cards, filtering, onMove, onMoveTo, onEdit, onDelete, onAdd }: Props) {
  const [over, setOver] = useState(false)
  // id of the card the dragged card would be inserted before; null = end of column
  const [dropBefore, setDropBefore] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const titleId = `column-${id}-title`

  const findDropTarget = (clientY: number): string | null => {
    const els = listRef.current?.querySelectorAll<HTMLElement>('[data-card-id]') ?? []
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (clientY < r.top + r.height / 2) return el.dataset.cardId ?? null
    }
    return null
  }

  const reset = () => {
    setOver(false)
    setDropBefore(null)
  }

  return (
    <section
      className={`column${over ? ' drag-over' : ''}`}
      data-testid={`column-${id}`}
      aria-labelledby={titleId}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setOver(true)
        setDropBefore(findDropTarget(e.clientY))
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) reset()
      }}
      onDrop={(e) => {
        e.preventDefault()
        const cardId = e.dataTransfer.getData('text/plain')
        const before = findDropTarget(e.clientY)
        reset()
        if (cardId) onMove(cardId, id, before)
      }}
    >
      <h2 className="column-title" id={titleId}>
        {label}{' '}
        <span className="count">
          {cards.length}
          <span className="sr-only"> {cards.length === 1 ? 'card' : 'cards'}</span>
        </span>
      </h2>
      <ul className="column-cards" role="list" ref={listRef}>
        {cards.map((c) => (
          <li key={c.id} data-card-id={c.id}>
            {over && dropBefore === c.id && <div className="drop-line" aria-hidden="true" />}
            <Card card={c} onEdit={onEdit} onDelete={onDelete} onMoveTo={onMoveTo} />
          </li>
        ))}
        {over && dropBefore === null && cards.length > 0 && (
          <li className="drop-line" aria-hidden="true" />
        )}
        {cards.length === 0 && (
          <li className="empty-col">{filtering ? 'No matching cards' : 'No cards. Drag one here, or add a card.'}</li>
        )}
      </ul>
      <button className="add-in-col" onClick={() => onAdd(id)}>
        + Add card<span className="sr-only"> to {label}</span>
      </button>
    </section>
  )
}
