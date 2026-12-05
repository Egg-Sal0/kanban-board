import '@testing-library/jest-dom/vitest'
import { webcrypto } from 'node:crypto'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { fakeSupabase } from './fakeSupabase'

// Safety net: every test file gets the in-memory fake instead of the real Supabase client,
// so no test can ever reach the real database (the real module isn't even loaded).
vi.mock('../lib/supabase', () => ({ supabase: fakeSupabase }))

// jsdom has no <dialog>.showModal()/close(); give it the minimum the app needs.
if (typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
}

if (!globalThis.crypto?.randomUUID) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

beforeEach(() => {
  fakeSupabase.__reset()
  // Second safety net: any attempt to reach the network from a test fails loudly instead of hitting a real server.
  vi.stubGlobal('fetch', () => {
    throw new Error('Network access is blocked in tests. Use the fake Supabase client (src/test/fakeSupabase.ts).')
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
  document.title = ''
  document.head.querySelector('meta[name="robots"]')?.remove()
})
