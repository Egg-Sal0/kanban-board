// Locks in project configuration fixed during the audits. (Not type-checked by tsc; Vitest runs it directly.)
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DESCRIPTION } from '../build/plugins'

// Read the real files from disk (Vite refuses to import .env* files, and we want the exact bytes anyway).
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8')
const ci = read('.github/workflows/ci.yml')
const gitignore = read('.gitignore')
const envExample = read('.env.example')
const html = read('index.html')
const pkgRaw = read('package.json')
const vercelRaw = read('vercel.json')

const BOM = '\uFEFF'
const doc = new DOMParser().parseFromString(html, 'text/html')
const pkg = JSON.parse(pkgRaw)
const vercel = JSON.parse(vercelRaw)
const content = (selector: string) => doc.querySelector(selector)?.getAttribute('content')
const publicFiles = Object.keys(import.meta.glob('../public/*')).map((p) => p.split('/').pop())

describe('index.html: SEO and GEO (audit)', () => {
  it('declares its language and a mobile viewport that does not block zooming', () => {
    expect(doc.documentElement.lang).toBe('en')
    const viewport = content('meta[name="viewport"]') ?? ''
    expect(viewport).toContain('width=device-width')
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/)
  })

  it('has a descriptive title and a meta description of a sensible length', () => {
    expect(doc.title.length).toBeGreaterThanOrEqual(15)
    expect(doc.title.length).toBeLessThanOrEqual(70)
    expect(doc.title).toMatch(/kanban/i)
    const description = content('meta[name="description"]') ?? ''
    expect(description.length).toBeGreaterThanOrEqual(50)
    expect(description.length).toBeLessThanOrEqual(165)
    expect(description).toBe(DESCRIPTION) // one wording shared with the structured data
  })

  it('has Open Graph and Twitter card tags', () => {
    expect(content('meta[property="og:type"]')).toBe('website')
    expect(content('meta[property="og:site_name"]')).toBe('Team Kanban Board')
    expect(content('meta[property="og:title"]')).toBeTruthy()
    expect(content('meta[property="og:description"]')).toBeTruthy()
    expect(content('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(content('meta[name="twitter:title"]')).toBeTruthy()
    expect(content('meta[name="twitter:description"]')).toBeTruthy()
  })

  it('links a favicon, a touch icon and a theme colour', () => {
    expect(doc.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.svg')
    expect(doc.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')).toBe('/apple-touch-icon.png')
    expect(content('meta[name="theme-color"]')).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('contains no hard-coded absolute URLs: canonical, og:url and og:image come from the build (no made-up domain)', () => {
    expect(html).not.toMatch(/https?:\/\//)
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull()
    expect(doc.querySelector('meta[property="og:image"]')).toBeNull()
  })

  it('has real content in the HTML for crawlers that do not run JavaScript, with a clean heading structure', () => {
    const root = doc.getElementById('root')!
    expect(root.querySelector('main')).not.toBeNull()
    expect(root.querySelectorAll('h1')).toHaveLength(1)
    expect(root.querySelector('h1')?.textContent).toBe('Team Kanban Board')
    expect(root.querySelectorAll('h2')).toHaveLength(1)
    expect(root.querySelectorAll('li').length).toBeGreaterThanOrEqual(4)
    expect(root.textContent).toMatch(/Backlog, In Progress, In Review and Done/)
    expect(html).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/)
  })

  it('loads the app as a module and has no inline script (the CSP forbids it)', () => {
    expect(doc.querySelector('script[type="module"][src="/src/main.tsx"]')).not.toBeNull()
    expect(doc.querySelectorAll('script:not([src])')).toHaveLength(0)
  })

  it('has no hidden byte-order-mark characters', () => {
    expect(html).not.toContain(BOM)
  })
})

describe('public/ assets', () => {
  it.each(['favicon.svg', 'apple-touch-icon.png', 'og-image.png', 'llms.txt'])('ships %s', (file) => {
    expect(publicFiles).toContain(file)
  })

  it('leaves robots.txt and sitemap.xml to the build (they depend on the site URL)', () => {
    expect(publicFiles).not.toContain('robots.txt')
    expect(publicFiles).not.toContain('sitemap.xml')
  })
})

describe('vercel.json: deployment (audit)', () => {
  const header = (source: string, key: string) =>
    vercel.headers.find((h: any) => h.source === source)?.headers.find((h: any) => h.key === key)?.value

  it('runs the tests before building, so a failing test blocks the deploy', () => {
    expect(vercel.buildCommand).toBe('npm test && npm run build')
  })

  it('caches built files for a year and always revalidates the HTML', () => {
    expect(header('/assets/(.*)', 'Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(header('/(index.html)?', 'Cache-Control')).toBe('no-cache')
  })

  it('sends the security headers on every response', () => {
    expect(header('/(.*)', 'X-Content-Type-Options')).toBe('nosniff')
    expect(header('/(.*)', 'X-Frame-Options')).toBe('DENY')
    expect(header('/(.*)', 'Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(header('/(.*)', 'Permissions-Policy')).toContain('camera=()')
  })

  it('does not rewrite unknown paths to the app, so missing files return real 404s', () => {
    expect(vercel.rewrites).toBeUndefined()
  })
})

describe('.gitignore: keeping secrets out of the public repo (audit)', () => {
  // Minimal gitignore evaluation: later rules win, "!" re-includes, "*" is a wildcard, trailing "/" is ignored.
  const rules = gitignore
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const negate = l.startsWith('!')
      const pattern = (negate ? l.slice(1) : l).replace(/\/$/, '')
      const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$')
      return { negate, re }
    })
  const ignored = (name: string) => rules.reduce((state, r) => (r.re.test(name) ? !r.negate : state), false)

  it('ignores local environment files, including the Vercel token one', () => {
    expect(ignored('.env.local')).toBe(true)
    expect(ignored('.env')).toBe(true)
    expect(ignored('.env.production')).toBe(true)
  })

  it('keeps the .env.example template committable even though .env* is ignored (regression: Vercel added a rule that hid it)', () => {
    expect(ignored('.env.example')).toBe(false)
  })

  it('ignores dependencies, build output and the Vercel link folder', () => {
    for (const name of ['node_modules', 'dist', '.vercel']) expect(ignored(name)).toBe(true)
  })

  it('the committed .env.example holds placeholders only, never a real key', () => {
    expect(envExample).toContain('VITE_SUPABASE_URL=')
    // Only look at the lines that set a value (comments may legitimately warn about secret keys).
    const values = envExample
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith('#'))
      .join('\n')
    expect(values).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/) // a JWT-style key
    expect(values).not.toMatch(/sb_secret_/)
    expect(values).not.toMatch(/sb_publishable_(?!x+\b)[A-Za-z0-9]{16,}/) // anything but the xxxx placeholder
    expect(values).not.toMatch(/service_role/i)
    expect(values).toMatch(/YOUR-PROJECT-REF/)
    expect(envExample).not.toContain(BOM)
  })
})

describe('package.json and CI (this task)', () => {
  it('has an npm test script that runs the unit tests once', () => {
    expect(pkg.scripts.test).toBe('vitest run')
    expect(pkg.scripts['test:watch']).toBe('vitest')
  })

  it('still type-checks before building', () => {
    expect(pkg.scripts.build).toMatch(/^tsc -b && vite build/)
  })

  it('lists the test tools as dev dependencies (so they never ship to visitors)', () => {
    for (const name of ['vitest', 'jsdom', '@testing-library/react', '@testing-library/user-event', '@testing-library/jest-dom'])
      expect(pkg.devDependencies).toHaveProperty(name)
    for (const name of ['vitest', '@testing-library/react']) expect(pkg.dependencies ?? {}).not.toHaveProperty(name)
  })

  it('has no service_role key or secret anywhere in the dependencies or scripts', () => {
    expect(pkgRaw).not.toMatch(/service_role|sb_secret_|eyJ[A-Za-z0-9_-]{20,}/)
  })

  it('runs tests and the build in GitHub Actions on pushes to main and on pull requests', () => {
    expect(ci).toMatch(/push:\s*\n\s*branches:\s*\[main\]/)
    expect(ci).toMatch(/pull_request:/)
    expect(ci).toContain('npm ci')
    expect(ci).toContain('run: npm test')
    expect(ci).toContain('run: npm run build')
    expect(ci.indexOf('npm test')).toBeLessThan(ci.indexOf('npm run build'))
  })

  it('gives CI read-only permissions and needs no secrets', () => {
    expect(ci).toMatch(/permissions:\s*\n\s*contents:\s*read/)
    expect(ci).not.toMatch(/secrets\./)
  })
})
