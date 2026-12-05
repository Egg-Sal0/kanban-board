import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Auth() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      // Generic text on purpose: don't reveal whether an email has an account.
      if (error) setMessage({ kind: 'error', text: 'Email or password is incorrect.' })
    } else {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })
      if (error) setMessage({ kind: 'error', text: error.message })
      else if (!data.session)
        setMessage({ kind: 'info', text: 'Check your email to confirm your account, then sign in.' })
    }
    setBusy(false)
  }

  return (
    <main className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <h1>Team Kanban Board</h1>
        <p className="auth-sub">{mode === 'in' ? 'Sign in to see your cards.' : 'Create an account.'}</p>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            maxLength={72}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            aria-describedby={mode === 'up' ? 'pw-hint' : undefined}
          />
          {mode === 'up' && (
            <span className="optional" id="pw-hint">
              At least 8 characters.
            </span>
          )}
        </label>
        {message && (
          <div className={`auth-msg ${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
            {message.text}
          </div>
        )}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Sign up'}
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setMode(mode === 'in' ? 'up' : 'in')
            setMessage(null)
          }}
        >
          {mode === 'in' ? 'No account? Sign up' : 'Have an account? Sign in'}
        </button>
        <p className="auth-note">Your cards are private. Only you can see and change them.</p>
      </form>
    </main>
  )
}
