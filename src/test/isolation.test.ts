import { describe, expect, it } from 'vitest'
import { supabase } from '../lib/supabase'
import { fakeSupabase } from './fakeSupabase'

describe('Test isolation: tests can never reach the real Supabase database', () => {
  it('the app’s supabase client is the in-memory fake, not the real client', () => {
    expect(supabase).toBe(fakeSupabase as unknown)
  })

  it('network access is blocked', () => {
    expect(() => fetch('https://niaxqaotmvaqflscopdd.supabase.co/rest/v1/cards')).toThrow(/Network access is blocked/)
  })

  it('the fake refuses tables the app does not use', () => {
    expect(() => fakeSupabase.from('profiles')).toThrow(/Unexpected table/)
  })

  it('the fake behaves like the database: invalid rows and forged owners are rejected', async () => {
    fakeSupabase.__signInAs()
    const valid = { id: '00000000-0000-4000-8000-000000000001', title: 't', assignee: '', priority: 'Medium', due_date: null, status: 'backlog', position: 1 }
    expect((await fakeSupabase.from('cards').insert({ ...valid, title: '' })).error).not.toBeNull() // empty title
    expect((await fakeSupabase.from('cards').insert({ ...valid, priority: 'Urgent' })).error).not.toBeNull()
    expect((await fakeSupabase.from('cards').insert({ ...valid, created_by: 'someone-else' })).error).not.toBeNull()
    expect((await fakeSupabase.from('cards').insert({ ...valid, user_id: 'x' })).error).not.toBeNull() // unknown column
    expect((await fakeSupabase.from('cards').insert(valid)).error).toBeNull()
    expect((await fakeSupabase.from('cards').insert(valid)).error).not.toBeNull() // duplicate id
  })

  it('signed-out requests are rejected, like row-level security does', async () => {
    const result = await fakeSupabase.from('cards').select('*').order('position')
    expect(result.error).not.toBeNull()
  })
})
