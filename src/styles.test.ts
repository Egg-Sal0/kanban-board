import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Read the real stylesheet from disk (Vitest blanks out CSS imports, even with ?raw).
const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'index.css'), 'utf8')

/**
 * Locks in the accessibility audit's visual fixes by reading the real stylesheet.
 * WCAG 2.2: 1.4.3 text contrast 4.5:1, 1.4.11 UI-component contrast 3:1, 2.5.8 target size 24px,
 * 2.4.7 focus visible, 1.4.10 reflow, 2.3.3 reduced motion.
 */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&')

/** Declarations of the first rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const m = new RegExp(`(?:^|\\})\\s*${escapeRe(selector)}\\s*\\{([^}]*)\\}`, 'm').exec(css)
  if (!m) throw new Error(`No CSS rule found for "${selector}"`)
  return m[1]
}
function decl(selector: string, prop: string): string {
  const m = new RegExp(`(?:^|[;\\s])${escapeRe(prop)}:\\s*([^;]+)`).exec(rule(selector))
  if (!m) throw new Error(`"${selector}" has no ${prop}`)
  return m[1].trim()
}
const hexOf = (value: string): string => {
  const matches = [...value.matchAll(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi)]
  if (!matches.length) throw new Error(`No hex colour in "${value}"`)
  const h = matches[matches.length - 1][1]
  return '#' + (h.length === 3 ? [...h].map((c) => c + c).join('') : h).toLowerCase()
}
const color = (selector: string, prop = 'color') => hexOf(decl(selector, prop))

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const px = (selector: string, prop: string) => parseFloat(decl(selector, prop))

const WHITE = '#ffffff'
const COLUMN_BG = color('.column', 'background')
const TOAST_BG = color('.toast', 'background')

describe('colour contrast for text (WCAG 1.4.3, at least 4.5:1)', () => {
  it('the helper agrees with known values', () => {
    expect(contrast('#000000', WHITE)).toBeCloseTo(21, 0)
    expect(contrast('#777777', WHITE)).toBeCloseTo(4.48, 1)
  })

  it.each(['.badge.high', '.badge.medium', '.badge.low'])('priority badge %s has readable white text', (selector) => {
    expect(contrast(color(selector, 'background'), WHITE)).toBeGreaterThanOrEqual(4.5)
  })

  it('Medium and Low badges use the darker colours from the audit (they were about 3.2:1 before)', () => {
    expect(contrast(color('.badge.medium', 'background'), WHITE)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.badge.low', 'background'), WHITE)).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['.due', WHITE],
    ['.due.overdue', WHITE],
    ['.due.today', WHITE],
    ['.optional', WHITE],
    ['.auth-sub', WHITE],
    ['.auth-note', WHITE],
    ['.whoami', WHITE],
    ['.icon-btn', WHITE],
    ['.empty-col', COLUMN_BG],
    ['.add-in-col', COLUMN_BG],
  ])('%s is readable on its background', (selector, background) => {
    expect(contrast(color(selector), background)).toBeGreaterThanOrEqual(4.5)
  })

  it('chips, buttons, banners and the toast are readable', () => {
    expect(contrast(color('.overdue-chip'), color('.overdue-chip', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.today-chip'), color('.today-chip', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(WHITE, color('.btn.primary', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(WHITE, color('.btn.danger', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.banner.error'), color('.banner.error', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.banner.info'), color('.banner.info', 'background'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.toast button'), TOAST_BG)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('.link-btn'), WHITE)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('colour contrast for controls and focus (WCAG 1.4.11, at least 3:1)', () => {
  it.each(['.modal input, .modal select', '.toolbar select, .search', '.auth-card input', '.card-move select'])(
    'form field border %s is visible against white (it was a pale #d1d5db at 1.5:1)',
    (selector) => {
      expect(contrast(color(selector, 'border'), WHITE)).toBeGreaterThanOrEqual(3)
    },
  )

  it('the focus ring is visible on white and on the grey columns, and is at least 2px thick', () => {
    const ring = decl(':focus-visible', 'outline')
    expect(parseFloat(ring)).toBeGreaterThanOrEqual(2)
    expect(contrast(hexOf(ring), WHITE)).toBeGreaterThanOrEqual(3)
    expect(contrast(hexOf(ring), COLUMN_BG)).toBeGreaterThanOrEqual(3)
  })

  it('the focus ring on the dark toast is light enough to see', () => {
    expect(contrast(color('.toast :focus-visible', 'outline-color'), TOAST_BG)).toBeGreaterThanOrEqual(3)
  })

  it('never removes the focus outline', () => {
    expect(css).not.toMatch(/outline\s*:\s*(none|0)\b/)
    expect(css).not.toMatch(/outline-style\s*:\s*none/)
  })

  it('highlights the whole card when anything inside it has focus', () => {
    expect(css).toContain('.card:focus-within')
  })
})

describe('touch and click targets (WCAG 2.5.8, at least 24px)', () => {
  it.each([
    ['.icon-btn', 'min-width'],
    ['.icon-btn', 'min-height'],
    ['.link-btn', 'min-height'],
    ['.toast button', 'min-height'],
    ['.banner button', 'min-height'],
    ['.card-move select', 'min-height'],
  ])('%s %s is at least 24px', (selector, prop) => {
    expect(px(selector, prop)).toBeGreaterThanOrEqual(24)
  })
})

describe('keyboard and screen-reader helpers', () => {
  it('has a visually-hidden class that keeps text available to screen readers', () => {
    const sr = rule('.sr-only')
    expect(sr).toMatch(/position:\s*absolute/)
    expect(sr).toMatch(/clip/)
    expect(sr).not.toMatch(/display:\s*none/) // display:none would hide it from screen readers too
    expect(sr).not.toMatch(/visibility:\s*hidden/)
  })

  it('the skip link is off-screen until it receives focus', () => {
    expect(decl('.skip-link', 'top')).toMatch(/^-\d+px$/)
    expect(css).toMatch(/\.skip-link:focus\s*\{[^}]*top:\s*8px/)
  })

  it('the per-card Move menu stays reachable by keyboard: collapsed with max-height, never display:none', () => {
    const hidden = rule('.card-move')
    expect(hidden).toMatch(/max-height:\s*0/)
    expect(hidden).not.toMatch(/display:\s*none/)
    expect(css).toMatch(/\.card:focus-within \.card-move\s*\{[^}]*max-height:\s*\d+px/)
    expect(css).toMatch(/@media \(hover: none\)\s*\{\s*\.card-move/) // always visible on touch screens
  })

  it('hides the delete × only visually (opacity), so it stays focusable', () => {
    expect(rule('.card .icon-btn')).toMatch(/opacity:\s*0/)
    expect(rule('.card .icon-btn')).not.toMatch(/display:\s*none|visibility:\s*hidden/)
    expect(css).toMatch(/\.card:focus-within \.icon-btn/)
    expect(css).toMatch(/@media \(hover: none\)\s*\{\s*\.card \.icon-btn\s*\{\s*opacity:\s*1/)
  })
})

describe('layout and motion', () => {
  it('stacks the columns on narrow screens instead of scrolling sideways (WCAG 1.4.10 reflow)', () => {
    expect(css).toMatch(/@media \(max-width: 700px\)\s*\{[^@]*\.board\s*\{\s*grid-template-columns:\s*1fr/)
  })

  it('switches transitions and animations off for people who ask for reduced motion', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*transition:\s*none/)
  })

  it('styles the native dialog and its backdrop', () => {
    expect(rule('dialog.modal')).toMatch(/max-height/)
    expect(css).toContain('dialog.modal::backdrop')
    expect(css).not.toMatch(/\.overlay\s*\{/) // the old click-through overlay is gone
  })

  it('does not rely on a fixed pixel font size for body text', () => {
    expect(rule('body')).not.toMatch(/font-size:\s*\d+px/)
  })
})
