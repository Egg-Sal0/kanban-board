import { useEffect, useState } from 'react'
import Board from './components/Board'
import CardModal from './components/CardModal'
import type { CardData, Status } from './types'

const STORAGE_KEY = 'kanban-board-v1'

function load(): CardData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as CardData[]) : []
  } catch {
    return []
  }
}

type ModalState = { card: CardData | null } | null

export default function App() {
  const [cards, setCards] = useState<CardData[]>(load)
  const [modal, setModal] = useState<ModalState>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards))
  }, [cards])

  const save = (data: Omit<CardData, 'id' | 'status'>, existing: CardData | null) => {
    if (existing) {
      setCards((cs) => cs.map((c) => (c.id === existing.id ? { ...c, ...data } : c)))
    } else {
      setCards((cs) => [...cs, { ...data, id: crypto.randomUUID(), status: 'backlog' }])
    }
    setModal(null)
  }

  const remove = (id: string) => {
    setCards((cs) => cs.filter((c) => c.id !== id))
    setModal(null)
  }

  const move = (id: string, status: Status) =>
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, status } : c)))

  return (
    <div className="app">
      <header className="app-header">
        <h1>Team Kanban Board</h1>
        <button className="btn primary" onClick={() => setModal({ card: null })}>
          + Add Card
        </button>
      </header>
      <Board
        cards={cards}
        onMove={move}
        onEdit={(card) => setModal({ card })}
        onDelete={remove}
      />
      {modal && (
        <CardModal
          card={modal.card}
          onSave={(d) => save(d, modal.card)}
          onDelete={modal.card ? () => remove(modal.card!.id) : undefined}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
