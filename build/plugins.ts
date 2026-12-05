import type { HtmlTagDescriptor, Plugin } from 'vite'
import { cleanEnv } from '../src/lib/env'

export const SITE_NAME = 'Team Kanban Board'
export const DESCRIPTION =
  'A private, accessible kanban board. Organize tasks across Backlog, In Progress, In Review and Done, with drag-and-drop or keyboard moves. Your cards stay yours.'
export const OG_IMAGE_ALT =
  'Team Kanban Board: four columns of task cards titled Backlog, In Progress, In Review and Done.'

// Content-Security-Policy, injected into the production build only (the dev server needs inline scripts for HMR).
export function csp(rawSupabaseUrl: string): Plugin {
  const supabaseUrl = cleanEnv(rawSupabaseUrl)
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src 'self' ${supabaseUrl}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  }
}

// SEO tags that depend on deployment settings. Absolute URLs are only written when a site URL is set,
// so the build never points search engines or social sites at a made-up domain.
export function seo(rawSiteUrl: string, rawSupabaseUrl: string): Plugin {
  const base = cleanEnv(rawSiteUrl).replace(/\/+$/, '')
  const supabaseUrl = cleanEnv(rawSupabaseUrl)
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    description: DESCRIPTION,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    featureList: [
      'Four-column kanban board',
      'Drag-and-drop or keyboard card moves',
      'Search and filter by assignee or priority',
      'Private per-user cards',
    ],
    ...(base ? { url: `${base}/` } : {}),
  }
  return {
    name: 'seo',
    apply: 'build',
    transformIndexHtml: () => {
      const tags: HtmlTagDescriptor[] = []
      // Warm up the connection the sign-in check needs first.
      if (supabaseUrl)
        tags.push({ tag: 'link', attrs: { rel: 'preconnect', href: supabaseUrl, crossorigin: '' }, injectTo: 'head-prepend' })
      if (base) {
        tags.push(
          { tag: 'link', attrs: { rel: 'canonical', href: `${base}/` }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:url', content: `${base}/` }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:image', content: `${base}/og-image.png` }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:image:height', content: '630' }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:image:alt', content: OG_IMAGE_ALT }, injectTo: 'head' },
          { tag: 'meta', attrs: { name: 'twitter:image', content: `${base}/og-image.png` }, injectTo: 'head' },
          { tag: 'meta', attrs: { name: 'twitter:image:alt', content: OG_IMAGE_ALT }, injectTo: 'head' },
        )
      }
      tags.push({
        tag: 'script',
        attrs: { type: 'application/ld+json' },
        // "<" is escaped so the JSON can never close the script tag early.
        children: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        injectTo: 'head',
      })
      return tags
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: ['User-agent: *', 'Allow: /', ...(base ? ['', `Sitemap: ${base}/sitemap.xml`] : []), ''].join('\n'),
      })
      if (base) {
        const today = new Date().toISOString().slice(0, 10)
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source:
            '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            `  <url><loc>${base}/</loc><lastmod>${today}</lastmod></url>\n` +
            '</urlset>\n',
        })
      }
    },
  }
}
