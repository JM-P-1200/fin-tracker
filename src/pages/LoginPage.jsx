import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Field, inputClass, ErrorNote } from '../components/ui'

export default function LoginPage() {
  const [mode, setMode] = useState('sign_in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const action =
      mode === 'sign_in'
        ? supabase.auth.signInWithPassword({ email, password })
        : supabase.auth.signUp({ email, password })
    const { data, error: err } = await action
    setBusy(false)
    if (err) setError(err.message)
    else if (mode === 'sign_up' && !data.session)
      setNotice('Account created. Check your email for a confirmation link, then sign in.')
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold tracking-tight">Fin Tracker</h1>
        <p className="mb-6 text-center text-sm text-stone-500">
          Receipts, allowances, and money on hand — in one place.
        </p>
        <form onSubmit={submit} className="rounded-xl border border-stone-200 bg-white p-5">
          <ErrorNote>{error}</ErrorNote>
          {notice && (
            <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
              {notice}
            </div>
          )}
          <div className="space-y-3">
            <Field label="Email">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                autoComplete="email"
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Please wait…' : mode === 'sign_in' ? 'Sign in' : 'Create account'}
            </Button>
          </div>
        </form>
        <button
          onClick={() => setMode(mode === 'sign_in' ? 'sign_up' : 'sign_in')}
          className="mt-4 w-full text-center text-sm text-stone-600 underline-offset-2 hover:underline"
        >
          {mode === 'sign_in' ? "Don't have an account? Sign up" : 'Have an account? Sign in'}
        </button>
      </div>
    </div>
  )
}
