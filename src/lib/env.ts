/**
 * Environment values can pick up an invisible byte-order mark or stray whitespace when they are pasted or piped
 * into a host's settings (this really happened on the first Vercel deploy). Strip both so a bad value can never
 * silently break the Supabase URL, the key, or the Content-Security-Policy.
 */
export const cleanEnv = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\uFEFF/g, '').trim() : ''
