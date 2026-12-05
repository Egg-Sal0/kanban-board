import { COLUMNS, PRIORITIES } from '../types'
import type { CardData, Priority, Status } from '../types'

// Keep in sync with the CHECK constraints on public.cards.
export const LIMITS = { title: 200, assignee: 100, cards: 2000 }

const STATUSES = COLUMNS.map((c) => c.id)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isRealDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Coerce untrusted input (localStorage, imported files, DB rows) into a safe card, or null if unusable. */
export function sanitizeCard(raw: unknown, index = 0): CardData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const title = clean(r.title, LIMITS.title)
  if (!title) return null
  return {
    id: typeof r.id === 'string' && UUID.test(r.id) ? r.id : crypto.randomUUID(),
    title,
    assignee: clean(r.assignee, LIMITS.assignee),
    priority: PRIORITIES.includes(r.priority as Priority) ? (r.priority as Priority) : 'Medium',
    dueDate: isRealDate(r.dueDate) ? r.dueDate : '',
    status: STATUSES.includes(r.status as Status) ? (r.status as Status) : 'backlog',
    position: typeof r.position === 'number' && Number.isFinite(r.position) ? r.position : index,
  }
}

/** Sanitize a list: caps the count, drops bad entries, removes duplicate ids. */
export function sanitizeCards(raw: unknown): CardData[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: CardData[] = []
  raw.slice(0, LIMITS.cards).forEach((item, i) => {
    const c = sanitizeCard(item, i)
    if (c && !seen.has(c.id)) {
      seen.add(c.id)
      out.push(c)
    }
  })
  return out
}
