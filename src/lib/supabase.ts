import { createClient } from '@supabase/supabase-js'
import { cleanEnv } from './env'

const url = cleanEnv(import.meta.env.VITE_SUPABASE_URL)
const key = cleanEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.')
}

// Publishable key only: what a user can do is decided by the database's Row Level Security policies.
export const supabase = createClient(url, key)
