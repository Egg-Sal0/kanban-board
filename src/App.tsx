import { Suspense, lazy, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import Auth from './components/Auth'
import { supabase } from './lib/supabase'

// The board (and everything it needs) is only downloaded after sign-in, so the public sign-in page stays light.
const BoardApp = lazy(() => import('./BoardApp'))

const SITE = 'Team Kanban Board'

function Loading() {
  return (
    <main>
      <div className="welcome" role="status">
        Loading…
      </div>
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // Page title and indexing hint follow the screen. Crawlers can't sign in, so they only ever see the sign-in page;
  // the extra noindex while signed in is a belt-and-braces guard for the private board.
  useEffect(() => {
    document.title = !ready ? SITE : session ? `Board · ${SITE}` : `${SITE}: a private, accessible kanban board`
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (session) {
      if (!robots) {
        robots = document.createElement('meta')
        robots.name = 'robots'
        document.head.appendChild(robots)
      }
      robots.content = 'noindex, nofollow'
    } else {
      robots?.remove()
    }
  }, [ready, session])

  if (!ready) return <Loading />
  if (!session) return <Auth />
  // key resets all board state when a different person signs in
  return (
    <Suspense fallback={<Loading />}>
      <BoardApp key={session.user.id} email={session.user.email ?? ''} />
    </Suspense>
  )
}
