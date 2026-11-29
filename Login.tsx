import { useState, type FormEvent } from 'react'
import { supabase, supabaseConfigured } from './lib/supabase'

function friendlyError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-Mail oder Passwort ist falsch.'
  if (/email not confirmed/i.test(message)) return 'Die E-Mail-Adresse ist noch nicht bestätigt.'
  if (/fetch|network/i.test(message)) return 'Keine Verbindung zum Server.'
  return 'Die Anmeldung ist fehlgeschlagen.'
}

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !email.trim() || !password) return
    setBusy(true)
    setError('')
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (signInError) setError(friendlyError(signInError.message))
    setBusy(false)
  }

  return <div className={`jarvis-app theme-${dark ? 'dark' : 'light'} login-screen`}>
    <div className="ambient ambient-top" /><div className="ambient ambient-bottom" />
    <form className="login-card" onSubmit={(event) => { void submit(event) }}>
      <span className="eyebrow">JARVIS</span>
      <h1>Anmelden</h1>
      {!supabaseConfigured && <p className="login-error">Die Server-Verbindung ist nicht eingerichtet (VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY fehlen).</p>}
      <input type="email" autoComplete="username" inputMode="email" placeholder="E-Mail" value={email} onChange={(event) => setEmail(event.target.value)} aria-label="E-Mail" />
      <input type="password" autoComplete="current-password" placeholder="Passwort" value={password} onChange={(event) => setPassword(event.target.value)} aria-label="Passwort" />
      {error && <p className="login-error" role="alert">{error}</p>}
      <button type="submit" className="diagnostic-action full" disabled={busy || !supabaseConfigured}>{busy ? 'Einen Moment ...' : 'Anmelden'}</button>
    </form>
  </div>
}
