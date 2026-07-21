import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button, ErrorNote, Field, inputClass } from '../components/ui'

export default function ResetPasswordPage() {
  const { completeRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirmPassword) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateError) return setError(updateError.message)
    window.history.replaceState({}, '', '/')
    completeRecovery()
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60">
        <img src="/favicon.svg" alt="Steward Financing" className="mb-6 h-14 w-14" />
        <h1 className="text-3xl font-black tracking-tight">Create a new password</h1>
        <p className="mb-6 mt-2 text-sm leading-6 text-slate-500">Your email link has been verified. Choose a new password for this account.</p>
        <ErrorNote>{error}</ErrorNote>
        <div className="space-y-4">
          <Field label="New password">
            <input type="password" minLength={8} required className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password">
            <input type="password" minLength={8} required className={inputClass} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
          </Field>
          <Button className="w-full" disabled={busy}>{busy ? 'Updating…' : 'Save new password'}</Button>
        </div>
      </form>
    </main>
  )
}
