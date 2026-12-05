import { COLUMNS } from '../types'
import type { CardData, Status } from '../types'
import Column from './Column'

interface Props {
  cards: CardData[]
  onMove: (id: string, status: Status) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
}

export default function Board({ cards, onMove, onEdit, onDelete }: Props) {
  return (
    <main className="board">
      {COLUMNS.map((col) => (
        <Column
          key={col.id}
          id={col.id}
          label={col.label}
          cards={cards.filter((c) => c.status === col.id)}
          onMove={onMove}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </main>
  )
}
