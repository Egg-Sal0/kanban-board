import { useRef, useState } from 'react'
import type { CardData, Status } from '../types'
import Card from './Card'

interface Props {
  id: Status
  label: string
  cards: CardData[]
  filtering: boolean
  onMove: (id: string, status: Status, beforeId: string | null) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
  onAdd: (status: Status) => void
}

export default function Column({ id, label, cards, filtering, onMove, onEdit, onDelete, onAdd }: Props) {
  const [over, setOver] = useState(false)
  // id of the card the dragged card would be inserted before; null = end of column
  const [dropBefore, setDropBefore] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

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
      <h2 className="column-title">
        {label} <span className="count">{cards.length}</span>
      </h2>
      <div className="column-cards" ref={listRef}>
        {cards.map((c) => (
          <div key={c.id} data-card-id={c.id}>
            {over && dropBefore === c.id && <div className="drop-line" />}
            <Card card={c} onEdit={onEdit} onDelete={onDelete} />
          </div>
        ))}
        {over && dropBefore === null && cards.length > 0 && <div className="drop-line" />}
        {cards.length === 0 && (
          <div className="empty-col">{filtering ? 'No matching cards' : 'Drop cards here'}</div>
        )}
      </div>
      <button className="add-in-col" onClick={() => onAdd(id)}>
        + Add card
      </button>
    </section>
  )
}
