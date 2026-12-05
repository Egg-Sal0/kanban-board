import { describe, expect, it } from 'vitest'
import { cleanEnv } from './env'
import { LIMITS, sanitizeCard, sanitizeCards } from './validate'

const ID = '00000000-0000-4000-8000-000000000001'

describe('sanitizeCard (security audit: never trust stored, imported or fetched data)', () => {
  it('keeps a valid card unchanged', () => {
    const card = { id: ID, title: 'Ship it', assignee: 'Sam', priority: 'High', dueDate: '2026-12-31', status: 'done', position: 7 }
    expect(sanitizeCard(card)).toEqual(card)
  })

  it.each([null, undefined, 42, 'text', [], true])('rejects non-object input: %j', (input) => {
    expect(sanitizeCard(input)).toBeNull()
  })

  it('rejects cards without a usable title', () => {
    expect(sanitizeCard({ id: ID })).toBeNull()
    expect(sanitizeCard({ id: ID, title: '' })).toBeNull()
    expect(sanitizeCard({ id: ID, title: '    ' })).toBeNull()
    expect(sanitizeCard({ id: ID, title: 123 })).toBeNull()
  })

  it('fills safe defaults so a damaged card can no longer crash the board (regression: priority was undefined)', () => {
    const card = sanitizeCard({ id: ID, title: 'Half a card' })
    expect(card).toMatchObject({ assignee: '', priority: 'Medium', dueDate: '', status: 'backlog' })
    expect(typeof card?.priority.toLowerCase()).toBe('string') // what Card.tsx does with it
  })

  it('caps title and assignee at the database limits', () => {
    const card = sanitizeCard({ id: ID, title: 'x'.repeat(5000), assignee: 'y'.repeat(5000) })
    expect(card?.title).toHaveLength(LIMITS.title)
    expect(card?.assignee).toHaveLength(LIMITS.assignee)
    expect(LIMITS).toMatchObject({ title: 200, assignee: 100 })
  })

  it('trims whitespace', () => {
    expect(sanitizeCard({ id: ID, title: '  padded  ', assignee: '  Sam ' })).toMatchObject({ title: 'padded', assignee: 'Sam' })
  })

  it('replaces unknown priority and status values', () => {
    expect(sanitizeCard({ id: ID, title: 't', priority: 'Urgent!!', status: 'archived' })).toMatchObject({
      priority: 'Medium',
      status: 'backlog',
    })
  })

  it.each(['2026-02-31', '2026-13-01', '12/31/2026', 'tomorrow', '2026-1-5', 20261231, '2026-12-31T00:00:00Z'])(
    'drops an invalid due date: %j',
    (dueDate) => {
      expect(sanitizeCard({ id: ID, title: 't', dueDate })?.dueDate).toBe('')
    },
  )

  it('accepts real dates, including a leap day', () => {
    expect(sanitizeCard({ id: ID, title: 't', dueDate: '2028-02-29' })?.dueDate).toBe('2028-02-29')
    expect(sanitizeCard({ id: ID, title: 't', dueDate: '2027-02-29' })?.dueDate).toBe('')
  })

  it('generates a fresh UUID when the id is missing or malformed', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    expect(sanitizeCard({ title: 't' })?.id).toMatch(uuid)
    expect(sanitizeCard({ id: "1'; drop table cards;--", title: 't' })?.id).toMatch(uuid)
    expect(sanitizeCard({ id: 12345, title: 't' })?.id).toMatch(uuid)
  })

  it('uses a finite number for position, falling back to the index', () => {
    expect(sanitizeCard({ id: ID, title: 't', position: 2.5 })?.position).toBe(2.5)
    expect(sanitizeCard({ id: ID, title: 't', position: NaN }, 9)?.position).toBe(9)
    expect(sanitizeCard({ id: ID, title: 't', position: Infinity }, 3)?.position).toBe(3)
    expect(sanitizeCard({ id: ID, title: 't', position: '5' }, 4)?.position).toBe(4)
  })

  it('keeps hostile text as inert data (React escapes it when rendered)', () => {
    const card = sanitizeCard({ id: ID, title: '<img src=x onerror=alert(1)>', assignee: '<script>x</script>' })
    expect(card?.title).toBe('<img src=x onerror=alert(1)>')
  })

  it('ignores unexpected extra fields instead of passing them through', () => {
    const card = sanitizeCard({ id: ID, title: 't', created_by: 'someone-else', isAdmin: true })
    expect(card).not.toHaveProperty('created_by')
    expect(card).not.toHaveProperty('isAdmin')
  })
})

describe('sanitizeCards', () => {
  it('returns an empty list for anything that is not an array', () => {
    for (const input of [null, undefined, {}, 'cards', 7]) expect(sanitizeCards(input)).toEqual([])
  })

  it('drops unusable entries and keeps the good ones', () => {
    const out = sanitizeCards([{ id: ID, title: 'ok' }, null, 'junk', { id: 'x' }, { title: '' }])
    expect(out).toHaveLength(1)
    expect(out[0].title).toBe('ok')
  })

  it('removes duplicate ids', () => {
    const out = sanitizeCards([
      { id: ID, title: 'first' },
      { id: ID, title: 'second' },
    ])
    expect(out.map((c) => c.title)).toEqual(['first'])
  })

  it('caps how many cards are accepted (a huge import cannot flood the board)', () => {
    const many = Array.from({ length: LIMITS.cards + 500 }, (_, i) => ({ title: `card ${i}` }))
    expect(sanitizeCards(many)).toHaveLength(LIMITS.cards)
    expect(LIMITS.cards).toBe(2000)
  })
})

describe('cleanEnv (regression: the first deploy shipped a Supabase URL and key with a hidden BOM character)', () => {
  it('strips a byte-order mark and surrounding whitespace', () => {
    expect(cleanEnv('\uFEFFhttps://example.supabase.co')).toBe('https://example.supabase.co')
    expect(cleanEnv('  sb_publishable_abc \n')).toBe('sb_publishable_abc')
    expect(cleanEnv('\uFEFF  \uFEFFvalue\uFEFF')).toBe('value')
  })

  it('returns an empty string for missing or non-string values', () => {
    expect(cleanEnv(undefined)).toBe('')
    expect(cleanEnv(null)).toBe('')
    expect(cleanEnv(5)).toBe('')
  })

  it('removes a BOM anywhere in the value, not just at the ends (a plain .trim() would miss these)', () => {
    expect(cleanEnv('https://exa\uFEFFmple.supabase.co')).toBe('https://example.supabase.co')
    expect(cleanEnv('sb_publishable_\uFEFFabc')).toBe('sb_publishable_abc')
  })
  it('leaves a clean value untouched', () => {
    expect(cleanEnv('https://niaxqaotmvaqflscopdd.supabase.co')).toBe('https://niaxqaotmvaqflscopdd.supabase.co')
  })
})
