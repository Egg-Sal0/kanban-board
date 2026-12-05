/**
 * An in-memory stand-in for the Supabase client. Tests never touch the real database or the network.
 *
 * It mirrors the parts of the real `cards` table the app depends on:
 *  - the same columns and CHECK constraints (so a client bug like sending an empty title is caught),
 *  - `created_by` defaults to the signed-in user, and clients may not send it,
 *  - rows are only visible/changeable to the user who created them (a behavioural stand-in for RLS).
 * The real Row Level Security policies are proven separately with SQL against the database; this fake only
 * lets us test how the app behaves under those rules.
 */

export type Row = {
  id: string
  title: string
  assignee: string
  priority: string
  due_date: string | null
  status: string
  position: number
  created_by: string
}

export type TestUser = { id: string; email: string }
export type Session = { user: TestUser } | null
type DbError = { message: string; code?: string }
type Result = { data: unknown; error: DbError | null }
type Op = 'select' | 'insert' | 'update' | 'delete'
export type Call = { op: Op; payload?: unknown; filter?: { column: string; value: unknown } }

export const USER_1: TestUser = { id: 'user-1', email: 'tester@example.com' }
export const USER_2: TestUser = { id: 'user-2', email: 'other@example.com' }

const COLUMNS = ['id', 'title', 'assignee', 'priority', 'due_date', 'status', 'position', 'created_by']
const PRIORITIES = ['High', 'Medium', 'Low']
const STATUSES = ['backlog', 'in-progress', 'in-review', 'done']

const state = {
  rows: [] as Row[],
  session: null as Session,
  calls: [] as Call[],
  failures: [] as { op: Op; message: string }[],
  listeners: new Set<(event: string, session: Session) => void>(),
  credentials: { email: USER_1.email, password: 'correct-horse-battery' },
}

/** Mirrors the table's CHECK constraints. Returns an error message, or null when the row is valid. */
function validate(row: Record<string, unknown>): string | null {
  for (const key of Object.keys(row)) if (!COLUMNS.includes(key)) return `column "${key}" of relation "cards" does not exist`
  if (typeof row.title !== 'string' || row.title.length < 1 || row.title.length > 200) return 'violates check constraint (title length 1-200)'
  if (typeof row.assignee !== 'string' || row.assignee.length > 100) return 'violates check constraint (assignee length <= 100)'
  if (!PRIORITIES.includes(row.priority as string)) return 'violates check constraint (priority)'
  if (!STATUSES.includes(row.status as string)) return 'violates check constraint (status)'
  if (typeof row.position !== 'number' || !Number.isFinite(row.position)) return 'invalid position'
  if (row.due_date !== null && row.due_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(row.due_date))) return 'invalid date'
  return null
}

class Query implements PromiseLike<Result> {
  private filter?: { column: string; value: unknown }
  private orderBy?: { column: string; ascending: boolean }
  constructor(
    private op: Op,
    private payload?: unknown,
  ) {}

  select() {
    return this
  }
  order(column: string, opts?: { ascending?: boolean }) {
    this.orderBy = { column, ascending: opts?.ascending ?? true }
    return this
  }
  eq(column: string, value: unknown) {
    this.filter = { column, value }
    return this
  }
  then<R1 = Result, R2 = never>(
    onfulfilled?: ((value: Result) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return Promise.resolve().then(() => this.run()).then(onfulfilled, onrejected)
  }

  private run(): Result {
    state.calls.push({ op: this.op, payload: this.payload, filter: this.filter })
    const failure = state.failures.findIndex((f) => f.op === this.op)
    if (failure !== -1) {
      const [{ message }] = state.failures.splice(failure, 1)
      return { data: null, error: { message } }
    }
    const user = state.session?.user
    if (!user) return { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } }
    const mine = (r: Row) => r.created_by === user.id
    const matches = (r: Row) => mine(r) && (!this.filter || (r as Record<string, unknown>)[this.filter.column] === this.filter.value)

    if (this.op === 'select') {
      const out = state.rows.filter(mine).map((r) => ({ ...r }))
      if (this.orderBy) {
        const { column, ascending } = this.orderBy
        out.sort((a, b) => {
          const d = (a as unknown as Record<string, number>)[column] - (b as unknown as Record<string, number>)[column]
          return ascending ? d : -d
        })
      }
      return { data: out, error: null }
    }

    if (this.op === 'insert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Record<string, unknown>[]
      const staged: Row[] = []
      for (const item of incoming) {
        if ('created_by' in item) return { data: null, error: { message: 'new row violates row-level security policy (client may not set created_by)' } }
        const row = { created_by: user.id, ...item } as Record<string, unknown>
        const problem = validate(row)
        if (problem) return { data: null, error: { message: problem, code: '23514' } }
        if (state.rows.some((r) => r.id === row.id) || staged.some((r) => r.id === row.id))
          return { data: null, error: { message: 'duplicate key value violates unique constraint "cards_pkey"', code: '23505' } }
        staged.push(row as unknown as Row)
      }
      state.rows.push(...staged) // all-or-nothing, like a single INSERT statement
      return { data: null, error: null }
    }

    if (this.op === 'update') {
      const patch = this.payload as Record<string, unknown>
      if ('created_by' in patch) return { data: null, error: { message: 'new row violates row-level security policy' } }
      for (const row of state.rows.filter(matches)) {
        const next = { ...row, ...patch } as Record<string, unknown>
        const problem = validate(next)
        if (problem) return { data: null, error: { message: problem, code: '23514' } }
        Object.assign(row, patch)
      }
      return { data: null, error: null }
    }

    state.rows = state.rows.filter((r) => !matches(r))
    return { data: null, error: null }
  }
}

const emit = (event: string) => state.listeners.forEach((cb) => cb(event, state.session))

export const fakeSupabase = {
  from(table: string) {
    if (table !== 'cards') throw new Error(`Unexpected table "${table}" (tests only know about "cards")`)
    return {
      select: (_columns?: string) => new Query('select'),
      insert: (payload: unknown) => new Query('insert', payload),
      update: (payload: unknown) => new Query('update', payload),
      delete: () => new Query('delete'),
    }
  },
  auth: {
    getSession: async () => ({ data: { session: state.session }, error: null }),
    onAuthStateChange: (cb: (event: string, session: Session) => void) => {
      state.listeners.add(cb)
      return { data: { subscription: { unsubscribe: () => state.listeners.delete(cb) } } }
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      if (email === state.credentials.email && password === state.credentials.password) {
        state.session = { user: USER_1 }
        emit('SIGNED_IN')
        return { data: { session: state.session }, error: null }
      }
      // Deliberately specific: the app must NOT repeat this to the user (it would reveal whether the account exists).
      return { data: { session: null }, error: { message: 'Invalid login credentials: no user found with that email' } }
    },
    signUp: async ({ email }: { email: string; password: string }) => {
      if (email === 'taken@example.com') return { data: { session: null, user: null }, error: { message: 'User already registered' } }
      // Email-confirmation flow: a user is created but no session until they confirm.
      return { data: { session: null, user: { id: 'new-user', email } }, error: null }
    },
    signOut: async () => {
      state.session = null
      emit('SIGNED_OUT')
      return { error: null }
    },
  },

  // ---- test controls (not part of the real client) ----
  __reset() {
    state.rows = []
    state.session = null
    state.calls = []
    state.failures = []
    state.listeners.clear()
  },
  __signInAs(user: TestUser = USER_1) {
    state.session = { user }
  },
  __emitAuth(session: Session) {
    state.session = session
    emit(session ? 'SIGNED_IN' : 'SIGNED_OUT')
  },
  __seed(rows: Partial<Row>[], owner: TestUser = USER_1) {
    rows.forEach((r, i) => state.rows.push(makeRow({ position: i + 1, created_by: owner.id, ...r })))
  },
  /** Make the next `op` fail with a database error, once. */
  __failNext(op: Op, message = 'simulated database failure') {
    state.failures.push({ op, message })
  },
  __rows: () => state.rows.map((r) => ({ ...r })),
  __calls: (op?: Op) => state.calls.filter((c) => !op || c.op === op),
  __credentials: () => ({ ...state.credentials }),
}

/** A valid UUID, so ids survive the app's sanitizing (which replaces malformed ids). */
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    id: uuid(1),
    title: 'Sample card',
    assignee: '',
    priority: 'Medium',
    due_date: null,
    status: 'backlog',
    position: 1,
    created_by: USER_1.id,
    ...overrides,
  }
}
