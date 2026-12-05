import { COLUMNS } from '../types'
import type { CardData, Status } from '../types'
import Column from './Column'

interface Props {
  cards: CardData[]
  filtering: boolean
  onMove: (id: string, status: Status, beforeId: string | null) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
  onAdd: (status: Status) => void
}

export default function Board({ cards, filtering, onMove, onEdit, onDelete, onAdd }: Props) {
  return (
    <main className="board">
      {COLUMNS.map((col) => (
        <Column
          key={col.id}
          id={col.id}
          label={col.label}
          cards={cards.filter((c) => c.status === col.id)}
          filtering={filtering}
          onMove={onMove}
          onEdit={onEdit}
          onDelete={onDelete}
          onAdd={onAdd}
        />
      ))}
    </main>
  )
}
