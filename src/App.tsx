import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import Auth from './components/Auth'
import Board from './components/Board'
import CardModal from './components/CardModal'
import { supabase } from './lib/supabase'
import { sanitizeCard, sanitizeCards } from './lib/validate'
import { COLUMNS, PRIORITIES } from './types'
import type { CardData, MoveAction, Priority, Status } from './types'

const LOCAL_KEY = 'kanban-board-v1' // cards saved in this browser before accounts existed
const UNDO_MS = 15000 // long enough for keyboard and screen-reader users; paused while hovered/focused

type Row = {
  id: string
  title: string
  assignee: string
  priority: string
  due_date: string | null
  status: string
  position: number
}

const toRow = (c: CardData) => ({
  id: c.id,
  title: c.title,
  assignee: c.assignee,
  priority: c.priority,
  due_date: c.dueDate || null,
  status: c.status,
  position: c.position,
})

const fromRow = (r: Row, i: number) => sanitizeCard({ ...r, dueDate: r.due_date }, i)

function readLocal(): CardData[] {
  try {
    return sanitizeCards(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'))
  } catch {
    return []
  }
}

const byPosition = (a: CardData, b: CardData) => a.position - b.position
const nextPosition = (cs: CardData[]) => cs.reduce((m, c) => Math.max(m, c.position), 0) + 1
const labelOf = (s: Status) => COLUMNS.find((c) => c.id === s)?.label ?? s

type ModalState = { card: CardData | null; status: Status } | null

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!ready)
    return (
      <main>
        <div className="welcome" role="status">
          Loading…
        </div>
      </main>
    )
  if (!session) return <Auth />
  // key resets all board state when a different person signs in
  return <BoardApp key={session.user.id} email={session.user.email ?? ''} />
}

function BoardApp({ email }: { email: string }) {
  const [cards, setCards] = useState<CardData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const [deleted, setDeleted] = useState<CardData | null>(null)
  const [query, setQuery] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<Priority | ''>('')
  const [localCards, setLocalCards] = useState<CardData[]>(readLocal)
  const [announcement, setAnnouncement] = useState('')
  const undoTimer = useRef<number | undefined>(undefined)
  const fileInput = useRef<HTMLInputElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef<string | null>(null)

  // Screen-reader announcements (polite live region). The non-breaking space lets an identical message repeat.
  const announce = (message: string) => setAnnouncement((prev) => (prev === message ? message + ' ' : message))

  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('cards').select('*').order('position', { ascending: true })
    if (error) {
      setError("Couldn't load your cards. Check your connection and try again.")
    } else {
      setCards((data as Row[]).map(fromRow).filter((c): c is CardData => c !== null))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => () => window.clearTimeout(undoTimer.current), [])

  // After a keyboard/menu move the card is re-created in its new spot; put focus back on it.
  useEffect(() => {
    const id = pendingFocus.current
    if (!id) return
    pendingFocus.current = null
    document.querySelector<HTMLElement>(`[data-card-id="${id}"] .card-open`)?.focus()
  }, [cards])

  // Run a database write. If it fails, tell the user and re-sync from the server so the screen never lies.
  const run = async (p: PromiseLike<{ error: unknown }>, failMessage: string) => {
    const { error } = await p
    if (error) {
      setError(failMessage)
      reload()
    }
  }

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

  // Tell screen-reader users how many cards match after the filters change (debounced while typing).
  const filterKey = `${query.trim()}|${assigneeFilter}|${priorityFilter}`
  const lastFilterKey = useRef(filterKey)
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return
    lastFilterKey.current = filterKey
    const t = window.setTimeout(() => announce(`${visibleCards.length} of ${cards.length} cards shown.`), 600)
    return () => window.clearTimeout(t)
  }, [filterKey])

  const startUndoTimer = () => {
    window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => setDeleted(null), UNDO_MS)
  }
  const pauseUndoTimer = () => window.clearTimeout(undoTimer.current)
  const dismissToast = () => {
    pauseUndoTimer()
    setDeleted(null)
    addButton.current?.focus()
  }

  const save = (data: Omit<CardData, 'id' | 'position'>, existing: CardData | null) => {
    if (existing) {
      setCards((cs) => cs.map((c) => (c.id === existing.id ? { ...c, ...data } : c)))
      run(
        supabase
          .from('cards')
          .update({
            title: data.title,
            assignee: data.assignee,
            priority: data.priority,
            due_date: data.dueDate || null,
            status: data.status,
          })
          .eq('id', existing.id),
        "Couldn't save your changes.",
      )
      announce(`Saved “${data.title}”.`)
    } else {
      const card: CardData = { ...data, id: crypto.randomUUID(), position: nextPosition(cards) }
      setCards((cs) => [...cs, card])
      run(supabase.from('cards').insert(toRow(card)), "Couldn't create the card.")
      announce(`Added “${card.title}” to ${labelOf(card.status)}.`)
    }
    setModal(null)
  }

  const remove = (id: string) => {
    const card = cards.find((c) => c.id === id)
    if (!card) return
    setDeleted(card)
    setCards((cs) => cs.filter((c) => c.id !== id))
    setModal(null)
    startUndoTimer()
    run(supabase.from('cards').delete().eq('id', id), "Couldn't delete the card.")
    // (the undo toast below is a status region, so it announces the deletion itself)
    // The deleted card's button is gone; don't leave keyboard focus stranded on the page body.
    addButton.current?.focus()
  }

  const undoDelete = () => {
    if (!deleted) return
    const card = deleted
    setCards((cs) => [...cs, card].sort(byPosition))
    run(supabase.from('cards').insert(toRow(card)), "Couldn't restore the card.")
    pauseUndoTimer()
    setDeleted(null)
    pendingFocus.current = card.id
    announce(`Restored “${card.title}”.`)
  }

  // Move a card to a column, placing it before `beforeId` (or at the end).
  const move = (id: string, status: Status, beforeId: string | null) => {
    const card = cards.find((c) => c.id === id)
    if (!card || id === beforeId) return
    const rest = cards.filter((c) => c.id !== id)
    const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1
    let position: number
    if (at === -1) position = nextPosition(rest)
    else if (at === 0) position = rest[0].position - 1
    else position = (rest[at - 1].position + rest[at].position) / 2
    const moved = { ...card, status, position }
    setCards(at === -1 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)])
    run(supabase.from('cards').update({ status, position }).eq('id', id), "Couldn't move the card.")
  }

  // Non-drag way to move a card: to another column, or up/down within its column.
  const moveCard = (card: CardData, action: MoveAction) => {
    if (action === 'up' || action === 'down') {
      const column = cards.filter((c) => c.status === card.status)
      const i = column.findIndex((c) => c.id === card.id)
      const j = action === 'up' ? i - 1 : i + 1
      if (j < 0 || j >= column.length) {
        announce(`“${card.title}” is already at the ${action === 'up' ? 'top' : 'bottom'} of ${labelOf(card.status)}.`)
        return
      }
      const before = action === 'up' ? column[j].id : (column[j + 1]?.id ?? null)
      pendingFocus.current = card.id
      move(card.id, card.status, before)
      announce(`Moved “${card.title}” ${action}: position ${j + 1} of ${column.length} in ${labelOf(card.status)}.`)
    } else {
      const total = cards.filter((c) => c.status === action).length + 1
      pendingFocus.current = card.id
      move(card.id, action, null)
      announce(`Moved “${card.title}” to ${labelOf(action)}: position ${total} of ${total}.`)
    }
  }

  const exportJson = () => {
    if (!window.confirm('The backup file includes the titles and assignee names on your cards. Keep it somewhere private. Download it?')) return
    const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kanban-board-${new Date().toLocaleDateString('en-CA')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Adds cards from a list (file or browser storage) to the board as NEW cards; never overwrites existing ones.
  const addMany = async (incoming: CardData[], failMessage: string) => {
    const base = nextPosition(cards)
    const rows = incoming.map((c, i) => toRow({ ...c, id: crypto.randomUUID(), position: base + i }))
    const { error } = await supabase.from('cards').insert(rows)
    if (error) setError(failMessage)
    else announce(`Added ${rows.length} cards.`)
    await reload()
    return !error
  }

  const importJson = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 2_000_000) return window.alert('That file is too large to be a board backup.')
    let incoming: CardData[] = []
    try {
      incoming = sanitizeCards(JSON.parse(await file.text()))
    } catch {
      /* handled below */
    }
    if (!incoming.length) return window.alert("That file doesn't contain any usable cards.")
    if (!window.confirm(`Add ${incoming.length} card(s) from this file to your board?`)) return
    await addMany(incoming, "Couldn't import those cards.")
  }

  const importLocal = async () => {
    if (await addMany(localCards, "Couldn't import your saved cards.")) {
      localStorage.removeItem(LOCAL_KEY)
      setLocalCards([])
    }
  }

  return (
    <div className="app">
      <a className="skip-link" href="#board">
        Skip to board
      </a>
      <header className="app-header">
        <h1>Team Kanban Board</h1>
        <div className="toolbar">
          <input
            type="search"
            className="search"
            placeholder="Search title or assignee…"
            aria-label="Search cards by title or assignee"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select aria-label="Filter by assignee" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="">All assignees</option>
            {assignees.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as Priority | '')}
          >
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
              Clear filters
            </button>
          )}
          <span className="divider" aria-hidden="true" />
          <button className="btn" onClick={exportJson} disabled={!cards.length} title="Download a backup (contains names)">
            Export
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()} title="Add cards from a backup file">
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
          <button
            ref={addButton}
            data-return-focus
            className="btn primary"
            onClick={() => setModal({ card: null, status: 'backlog' })}
          >
            + Add Card
          </button>
          <span className="divider" aria-hidden="true" />
          <span className="whoami" title={email}>
            <span className="sr-only">Signed in as </span>
            {email}
          </span>
          <button className="btn" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>

      {/* Screen-reader announcements for moves, saves, deletes and filter results */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {error && (
        <div className="banner error" role="alert">
          <span>{error}</span>
          <button onClick={() => setError('')}>Dismiss</button>
        </div>
      )}

      {localCards.length > 0 && !loading && (
        <div className="banner info" role="status">
          <span>
            Found {localCards.length} card(s) saved in this browser from before sign-in. Add them to your account?
          </span>
          <button onClick={importLocal}>Import</button>
          <button onClick={() => setLocalCards([])}>Not now</button>
        </div>
      )}

      {!loading && cards.length === 0 && (
        <div className="welcome">
          <strong>No cards yet.</strong> Choose <em>+ Add Card</em> to create one. Move cards between columns by dragging,
          or with the “Move…” menu on each card. Your cards are private to your account.
        </div>
      )}

      <Board
        cards={visibleCards}
        filtering={filtering}
        onMove={move}
        onMoveTo={moveCard}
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
        <div
          className="toast"
          role="status"
          onMouseEnter={pauseUndoTimer}
          onMouseLeave={startUndoTimer}
          onFocus={pauseUndoTimer}
          onBlur={startUndoTimer}
          onKeyDown={(e) => e.key === 'Escape' && dismissToast()}
        >
          <span>Deleted “{deleted.title}”</span>
          <button onClick={undoDelete}>Undo</button>
        </div>
      )}
    </div>
  )
}
