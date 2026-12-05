// Tests the build-time plugins that add security and SEO tags. (Not type-checked by tsc; Vitest runs it directly.)
import { describe, expect, it, vi } from 'vitest'
import { csp, seo, DESCRIPTION, OG_IMAGE_ALT } from '../build/plugins'

const BOM = '\uFEFF'
const SUPABASE = 'https://abc123.supabase.co'

const tagsOf = (plugin: any): any[] => plugin.transformIndexHtml()
const attr = (tags: any[], match: (t: any) => boolean) => tags.find(match)
const meta = (tags: any[], key: 'name' | 'property', value: string) => attr(tags, (t) => t.tag === 'meta' && t.attrs[key] === value)
const link = (tags: any[], rel: string) => attr(tags, (t) => t.tag === 'link' && t.attrs.rel === rel)
const jsonLd = (tags: any[]) => attr(tags, (t) => t.tag === 'script' && t.attrs.type === 'application/ld+json')

function emitted(plugin: any) {
  const emitFile = vi.fn()
  plugin.generateBundle.call({ emitFile }, {}, {})
  return Object.fromEntries(emitFile.mock.calls.map(([f]) => [f.fileName, f.source as string]))
}

describe('csp plugin (security audit)', () => {
  const policy = (url = SUPABASE) => tagsOf(csp(url))[0].attrs.content as string

  it('only runs for production builds, so the dev server keeps working', () => {
    expect((csp(SUPABASE) as any).apply).toBe('build')
  })

  it('is injected first in <head> so it applies to everything after it', () => {
    const [tag] = tagsOf(csp(SUPABASE))
    expect(tag).toMatchObject({ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy' } })
  })

  it('allows network connections only to itself and the configured Supabase project', () => {
    expect(policy()).toContain(`connect-src 'self' ${SUPABASE}`)
    expect(policy()).not.toMatch(/connect-src[^;]*\*/)
    expect(policy()).not.toMatch(/connect-src[^;]*https:(?!\/\/abc)/)
  })

  it('does not allow inline or eval scripts, plugins, or being framed', () => {
    const p = policy()
    expect(p).toMatch(/script-src 'self'(;|$)/)
    expect(p).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/)
    expect(p).toContain("object-src 'none'")
    expect(p).toContain("base-uri 'self'")
    expect(p).toContain("form-action 'self'")
    expect(p).toContain("frame-ancestors 'none'")
    expect(p).toContain("default-src 'self'")
  })

  it('still produces a valid policy when no Supabase URL is configured', () => {
    expect(policy('')).toMatch(/connect-src 'self'(;|$)/)
  })

  it('cleans a URL polluted with a hidden BOM character (regression: the first deploy had one)', () => {
    const p = policy(`${BOM}${SUPABASE}\n`)
    expect(p).not.toContain(BOM)
    expect(p).toContain(`connect-src 'self' ${SUPABASE}`)
  })
})

describe('seo plugin without a site URL (no made-up domain)', () => {
  const plugin = seo('', SUPABASE)
  const tags = tagsOf(plugin)

  it('adds no canonical link, no absolute social URLs', () => {
    expect(link(tags, 'canonical')).toBeUndefined()
    expect(meta(tags, 'property', 'og:url')).toBeUndefined()
    expect(meta(tags, 'property', 'og:image')).toBeUndefined()
    expect(meta(tags, 'name', 'twitter:image')).toBeUndefined()
  })

  it('still preconnects to Supabase, ahead of everything else', () => {
    expect(link(tags, 'preconnect')).toMatchObject({ attrs: { href: SUPABASE, crossorigin: '' }, injectTo: 'head-prepend' })
  })

  it('still adds structured data, without a url', () => {
    const data = JSON.parse(jsonLd(tags).children)
    expect(data).toMatchObject({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Team Kanban Board', operatingSystem: 'Web' })
    expect(data.description).toBe(DESCRIPTION)
    expect(data).not.toHaveProperty('url')
  })

  it('emits an open robots.txt with no Sitemap line, and no sitemap.xml', () => {
    const files = emitted(plugin)
    expect(Object.keys(files)).toEqual(['robots.txt'])
    expect(files['robots.txt']).toBe('User-agent: *\nAllow: /\n')
  })
})

describe('seo plugin with a site URL', () => {
  const plugin = seo('https://kanban.example.com///', SUPABASE)
  const tags = tagsOf(plugin)

  it('adds the canonical link and absolute social URLs, with trailing slashes tidied', () => {
    expect(link(tags, 'canonical').attrs.href).toBe('https://kanban.example.com/')
    expect(meta(tags, 'property', 'og:url').attrs.content).toBe('https://kanban.example.com/')
    expect(meta(tags, 'property', 'og:image').attrs.content).toBe('https://kanban.example.com/og-image.png')
    expect(meta(tags, 'name', 'twitter:image').attrs.content).toBe('https://kanban.example.com/og-image.png')
  })

  it('describes the social image for people who cannot see it (alt text)', () => {
    expect(meta(tags, 'property', 'og:image:alt').attrs.content).toBe(OG_IMAGE_ALT)
    expect(meta(tags, 'name', 'twitter:image:alt').attrs.content).toBe(OG_IMAGE_ALT)
    expect(meta(tags, 'property', 'og:image:width').attrs.content).toBe('1200')
    expect(meta(tags, 'property', 'og:image:height').attrs.content).toBe('630')
  })

  it('puts the address in the structured data', () => {
    expect(JSON.parse(jsonLd(tags).children).url).toBe('https://kanban.example.com/')
  })

  it('lists the sitemap in robots.txt and emits a valid sitemap.xml', () => {
    const files = emitted(plugin)
    expect(files['robots.txt']).toBe('User-agent: *\nAllow: /\n\nSitemap: https://kanban.example.com/sitemap.xml\n')
    expect(files['sitemap.xml']).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(files['sitemap.xml']).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(files['sitemap.xml']).toMatch(/<loc>https:\/\/kanban\.example\.com\/<\/loc>\s*<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
  })
})

describe('seo plugin hygiene', () => {
  it('never lets the JSON-LD close its own <script> tag (escapes "<")', () => {
    const data = jsonLd(tagsOf(seo('https://x.example', SUPABASE))).children as string
    expect(data).not.toContain('<')
  })

  it('cleans BOM characters and whitespace from both addresses (regression)', () => {
    const tags = tagsOf(seo(`${BOM}https://kanban.example.com/\n`, `${BOM}${SUPABASE} `))
    const all = JSON.stringify(tags)
    expect(all).not.toContain(BOM)
    expect(all).not.toContain('\\ufeff')
    expect(link(tags, 'preconnect').attrs.href).toBe(SUPABASE)
    expect(link(tags, 'canonical').attrs.href).toBe('https://kanban.example.com/')
  })

  it('cleans a BOM hidden in the middle of an address too (regression)', () => {
    const tags = tagsOf(seo('https://kanban.exa\uFEFFmple.com', 'https://pro\uFEFFject.supabase.co'))
    expect(JSON.stringify(tags)).not.toContain('\uFEFF')
    expect(link(tags, 'preconnect').attrs.href).toBe('https://project.supabase.co')
    expect(link(tags, 'canonical').attrs.href).toBe('https://kanban.example.com/')
    expect(tagsOf(csp('https://pro\uFEFFject.supabase.co'))[0].attrs.content).toContain("connect-src 'self' https://project.supabase.co")
  })
  it('skips the preconnect when no Supabase URL is configured', () => {
    expect(link(tagsOf(seo('', '')), 'preconnect')).toBeUndefined()
  })

  it('only runs for production builds', () => {
    expect((seo('', '') as any).apply).toBe('build')
  })
})
