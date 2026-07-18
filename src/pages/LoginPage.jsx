import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Field, inputClass, ErrorNote } from '../components/ui'

export default function LoginPage() {
  const [mode, setMode] = useState('sign_in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  function switchMode(nextMode) {
    setMode(nextMode)
    setError(null)
    setNotice(null)
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const action = mode === 'sign_in'
      ? supabase.auth.signInWithPassword({ email, password })
      : supabase.auth.signUp({ email, password })
    const { data, error: authError } = await action
    setBusy(false)
    if (authError) setError(authError.message)
    else if (mode === 'sign_up' && !data.session) {
      setNotice('Account created. Check your email for a confirmation link, then sign in.')
    }
  }

  async function resetPassword() {
    if (!email) return setError('Enter your email first, then choose Forgot password.')
    setBusy(true)
    setError(null)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    setBusy(false)
    if (resetError) setError(resetError.message)
    else setNotice('Password reset instructions were sent to your email.')
  }

  return (
    <div className="min-h-screen bg-white text-[#0f1419] lg:grid lg:grid-cols-[55%_45%]">
      <section className="relative flex min-h-[34vh] items-center justify-center overflow-hidden bg-[#1d9bf0] lg:min-h-screen">
        <div className="absolute h-[78vw] w-[78vw] max-w-[900px] rounded-full border-[14vw] border-white/10 lg:border-[150px]" />
        <div className="absolute h-[50vw] w-[50vw] max-w-[600px] rotate-45 rounded-[32%] border-[8vw] border-white/10 lg:border-[95px]" />
        <div className="relative flex h-28 w-28 items-center justify-center rounded-[2rem] bg-white text-6xl font-black text-[#1d9bf0] shadow-2xl sm:h-36 sm:w-36 sm:text-7xl lg:h-48 lg:w-48 lg:text-8xl">
          ₱
        </div>
      </section>

      <main className="flex min-h-[66vh] flex-col justify-center px-7 py-10 sm:px-14 lg:min-h-screen lg:px-[10%] xl:px-[14%]">
        <div className="w-full max-w-[520px]">
          <div className="mb-10 flex h-12 w-12 items-center justify-center rounded-xl bg-[#1d9bf0] text-2xl font-black text-white">₱</div>
          <h1 className="text-[clamp(2.8rem,5vw,4.5rem)] font-black leading-[0.98] tracking-[-0.045em]">
            Money,<br />happening now.
          </h1>
          <h2 className="mb-7 mt-10 text-2xl font-black tracking-tight sm:text-3xl">
            {mode === 'sign_in' ? 'Welcome back.' : 'Take control today.'}
          </h2>

          <form onSubmit={submit} className="max-w-[380px] space-y-4">
            <ErrorNote>{error}</ErrorNote>
            {notice && (
              <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</div>
            )}
            <Field label="Email address">
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={`${inputClass} h-12 rounded-lg border-slate-300 focus:border-[#1d9bf0] focus:ring-sky-100`}
                autoComplete="email"
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={`${inputClass} h-12 rounded-lg border-slate-300 focus:border-[#1d9bf0] focus:ring-sky-100`}
                autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
                placeholder="6 characters or more"
              />
            </Field>
            <button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-full bg-[#1d9bf0] px-5 text-sm font-bold text-white transition hover:bg-[#1a8cd8] disabled:bg-slate-300"
            >
              {busy ? 'Please wait…' : mode === 'sign_in' ? 'Sign in' : 'Create account'}
            </button>
            {mode === 'sign_in' && (
              <button type="button" onClick={resetPassword} disabled={busy} className="w-full text-center text-sm font-medium text-[#1d9bf0] hover:underline">
                Forgot password?
              </button>
            )}
          </form>

          <div className="mt-8 max-w-[380px]">
            <p className="mb-4 text-base font-bold">
              {mode === 'sign_in' ? "Don't have an account?" : 'Already have an account?'}
            </p>
            <button
              onClick={() => switchMode(mode === 'sign_in' ? 'sign_up' : 'sign_in')}
              className="h-12 w-full rounded-full border border-slate-300 bg-white px-5 text-sm font-bold text-[#1d9bf0] transition hover:bg-sky-50"
            >
              {mode === 'sign_in' ? 'Create account' : 'Sign in'}
            </button>
            <p className="mt-4 text-[11px] leading-4 text-slate-500">
              Owner accounts can manage everything. Invited people use the exact email assigned to them and see only their own expenses and balance.
            </p>
          </div>
        </div>

        <footer className="mt-12 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500 lg:absolute lg:bottom-5 lg:right-6">
          <span>Fin Tracker</span><span>Private by default</span><span>Powered by Supabase</span>
        </footer>
      </main>
    </div>
  )
}
