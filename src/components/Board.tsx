import { COLUMNS } from '../types'
import type { CardData, MoveAction, Status } from '../types'
import Column from './Column'

interface Props {
  cards: CardData[]
  filtering: boolean
  onMove: (id: string, status: Status, beforeId: string | null) => void
  onMoveTo: (card: CardData, action: MoveAction) => void
  onEdit: (card: CardData) => void
  onDelete: (id: string) => void
  onAdd: (status: Status) => void
}

export default function Board({ cards, filtering, onMove, onMoveTo, onEdit, onDelete, onAdd }: Props) {
  return (
    // tabIndex -1 lets the "Skip to board" link move focus here
    <main className="board" id="board" tabIndex={-1}>
      {COLUMNS.map((col) => (
        <Column
          key={col.id}
          id={col.id}
          label={col.label}
          cards={cards.filter((c) => c.status === col.id)}
          filtering={filtering}
          onMove={onMove}
          onMoveTo={onMoveTo}
          onEdit={onEdit}
          onDelete={onDelete}
          onAdd={onAdd}
        />
      ))}
    </main>
  )
}
