import { useState } from 'react'
import type { CardData, Status } from '../types'
import Card from './Card'

interface Props {
  id: Status
  label: string
  cards: CardData[]
  onMove: (id: string, status: Status) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
}

export default function Column({ id, label, cards, onMove, onEdit, onDelete }: Props) {
  const [over, setOver] = useState(false)

  return (
    <section
      className={`column${over ? ' drag-over' : ''}`}
      data-testid={`column-${id}`}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const cardId = e.dataTransfer.getData('text/plain')
        if (cardId) onMove(cardId, id)
      }}
    >
      <h2 className="column-title">
        {label} <span className="count">{cards.length}</span>
      </h2>
      <div className="column-cards">
        {cards.map((c) => (
          <Card key={c.id} card={c} onEdit={onEdit} onDelete={onDelete} />
        ))}
      </div>
    </section>
  )
}
