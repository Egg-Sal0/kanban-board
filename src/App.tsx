import { useEffect, useMemo, useRef, useState } from 'react'
import Board from './components/Board'
import CardModal from './components/CardModal'
import { COLUMNS, PRIORITIES } from './types'
import type { CardData, Priority, Status } from './types'

const STORAGE_KEY = 'kanban-board-v1'
const UNDO_MS = 6000

function load(): CardData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as CardData[]) : []
  } catch {
    return []
  }
}

function isValidCards(data: unknown): data is CardData[] {
  const statuses = COLUMNS.map((c) => c.id) as string[]
  return (
    Array.isArray(data) &&
    data.every(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.title === 'string' &&
        statuses.includes(c.status) &&
        PRIORITIES.includes(c.priority),
    )
  )
}

type ModalState = { card: CardData | null; status: Status } | null
type Deleted = { card: CardData; index: number } | null

export default function App() {
  const [cards, setCards] = useState<CardData[]>(load)
  const [modal, setModal] = useState<ModalState>(null)
  const [deleted, setDeleted] = useState<Deleted>(null)
  const [query, setQuery] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<Priority | ''>('')
  const undoTimer = useRef<number | undefined>(undefined)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards))
  }, [cards])

  useEffect(() => () => window.clearTimeout(undoTimer.current), [])

  const assignees = useMemo(
    () => [...new Set(cards.map((c) => c.assignee).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [cards],
  )

  const filtering = Boolean(query.trim() || assigneeFilter || priorityFilter)
  const visibleCards = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cards.filter(
      (c) =>
        (!q || c.title.toLowerCase().includes(q) || c.assignee.toLowerCase().includes(q)) &&
        (!assigneeFilter || c.assignee === assigneeFilter) &&
        (!priorityFilter || c.priority === priorityFilter),
    )
  }, [cards, query, assigneeFilter, priorityFilter])

  const save = (data: Omit<CardData, 'id'>, existing: CardData | null) => {
    if (existing) {
      setCards((cs) => cs.map((c) => (c.id === existing.id ? { ...c, ...data } : c)))
    } else {
      setCards((cs) => [...cs, { ...data, id: crypto.randomUUID() }])
    }
    setModal(null)
  }

  const remove = (id: string) => {
    const index = cards.findIndex((c) => c.id === id)
    if (index === -1) return
    setDeleted({ card: cards[index], index })
    setCards((cs) => cs.filter((c) => c.id !== id))
    setModal(null)
    window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => setDeleted(null), UNDO_MS)
  }

  const undoDelete = () => {
    if (!deleted) return
    const { card, index } = deleted
    setCards((cs) => {
      const next = [...cs]
      next.splice(Math.min(index, next.length), 0, card)
      return next
    })
    window.clearTimeout(undoTimer.current)
    setDeleted(null)
  }

  // Move a card to a column, placing it before `beforeId` (or at the end of the board order).
  const move = (id: string, status: Status, beforeId: string | null) =>
    setCards((cs) => {
      const card = cs.find((c) => c.id === id)
      if (!card || id === beforeId) return cs
      const rest = cs.filter((c) => c.id !== id)
      const moved = { ...card, status }
      const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1
      if (at === -1) return [...rest, moved]
      rest.splice(at, 0, moved)
      return rest
    })

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kanban-board-${new Date().toLocaleDateString('en-CA')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const importJson = async (file: File | undefined) => {
    if (!file) return
    try {
      const data: unknown = JSON.parse(await file.text())
      if (!isValidCards(data)) throw new Error('bad shape')
      if (cards.length && !window.confirm(`Replace your ${cards.length} current card(s) with ${data.length} imported card(s)?`)) return
      setCards(data)
    } catch {
      window.alert("That file doesn't look like a board exported from this app.")
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Team Kanban Board</h1>
        <div className="toolbar">
          <input
            type="search"
            className="search"
            placeholder="Search title or assignee…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="">All assignees</option>
            {assignees.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as Priority | '')}>
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {filtering && (
            <button
              className="btn"
              onClick={() => {
                setQuery('')
                setAssigneeFilter('')
                setPriorityFilter('')
              }}
            >
              Clear
            </button>
          )}
          <span className="divider" />
          <button className="btn" onClick={exportJson} disabled={!cards.length} title="Download a backup of the board">
            Export
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()} title="Restore from a backup file">
            Import
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              importJson(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button className="btn primary" onClick={() => setModal({ card: null, status: 'backlog' })}>
            + Add Card
          </button>
        </div>
      </header>

      {cards.length === 0 && (
        <div className="welcome">
          <strong>No cards yet.</strong> Click <em>+ Add Card</em> to create one, then drag cards between columns as work
          progresses. Your board is saved in this browser.
        </div>
      )}

      <Board
        cards={visibleCards}
        filtering={filtering}
        onMove={move}
        onEdit={(card) => setModal({ card, status: card.status })}
        onDelete={remove}
        onAdd={(status) => setModal({ card: null, status })}
      />

      {modal && (
        <CardModal
          card={modal.card}
          initialStatus={modal.status}
          assignees={assignees}
          onSave={(d) => save(d, modal.card)}
          onDelete={modal.card ? () => remove(modal.card!.id) : undefined}
          onClose={() => setModal(null)}
        />
      )}

      {deleted && (
        <div className="toast" role="status">
          <span>Deleted “{deleted.card.title}”</span>
          <button onClick={undoDelete}>Undo</button>
        </div>
      )}
    </div>
  )
}
