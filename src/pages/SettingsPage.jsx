import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { Button, Card, ErrorNote, Field, PageHeader, inputClass } from '../components/ui'

function Switch({ checked, onChange, label, description, disabled = false }) {
  return (
    <label className={`flex items-center justify-between gap-4 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span>
        <span className="block text-sm font-semibold text-stone-800">{label}</span>
        {description && <span className="block text-xs leading-5 text-stone-500">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-blue-600' : 'bg-stone-300'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </label>
  )
}

export default function SettingsPage() {
  const { session } = useAuth()
  const { people, refresh, userId, isManagedUser, managedPerson, settings, access } = useData()
  const [accessRows, setAccessRows] = useState([])
  const [categories, setCategories] = useState([])
  const [subcategories, setSubcategories] = useState({})
  const [newCategory, setNewCategory] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setAccessRows(people.map((person) => ({ ...person })))
  }, [people])

  useEffect(() => {
    setCategories(settings.categories || [])
    setSubcategories(settings.subcategories || {})
  }, [settings])

  function updateAccess(id, field, value) {
    setAccessRows((rows) => rows.map((row) => row.id === id ? { ...row, [field]: value } : row))
  }

  async function savePeopleAccess() {
    setBusy(true)
    setError(null)
    setNotice(null)
    for (const person of accessRows) {
      const { error: updateError } = await supabase.from('people').update({
        access_enabled: person.access_enabled,
        can_view_balance: person.can_view_balance,
        can_view_handouts: person.can_view_handouts,
        can_view_expenses: person.can_view_expenses,
        can_add_expenses: person.can_add_expenses,
      }).eq('id', person.id)
      if (updateError) {
        setBusy(false)
        return setError(updateError.message)
      }
    }
    await refresh()
    setBusy(false)
    setNotice('People access settings saved.')
  }

  function addCategory() {
    const value = newCategory.trim()
    if (!value || categories.includes(value)) return
    setCategories([...categories.filter((category) => category !== 'Other'), value, 'Other'])
    setNewCategory('')
  }

  function addSubcategory(category) {
    setSubcategories({ ...subcategories, [category]: [...(subcategories[category] || []), ''] })
  }

  function updateSubcategory(category, index, value) {
    setSubcategories({
      ...subcategories,
      [category]: (subcategories[category] || []).map((item, itemIndex) => itemIndex === index ? value : item),
    })
  }

  async function saveCategorySettings() {
    setBusy(true)
    setError(null)
    setNotice(null)
    const cleanedSubcategories = Object.fromEntries(categories.map((category) => [
      category,
      [...new Set((subcategories[category] || []).map((item) => item.trim()).filter(Boolean))],
    ]))
    const { error: saveError } = await supabase.from('user_settings').upsert({
      user_id: userId,
      categories: [...new Set(categories.map((category) => category.trim()).filter(Boolean))],
      subcategories: cleanedSubcategories,
      updated_at: new Date().toISOString(),
    })
    setBusy(false)
    if (saveError) return setError(saveError.message)
    await refresh()
    setNotice('Category presets saved.')
  }

  async function changePassword(event) {
    event.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters for your new password.')
    if (password !== confirmPassword) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    setNotice(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateError) return setError(updateError.message)
    setPassword('')
    setConfirmPassword('')
    setNotice('Your password has been changed.')
  }

  return (
    <div>
      <PageHeader title="User settings" subtitle="Manage account security, people permissions, and expense presets." />
      <ErrorNote>{error}</ErrorNote>
      {notice && <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</div>}

      <div className="space-y-5">
        <Card>
          <h2 className="text-lg font-bold">Your account</h2>
          <p className="mt-1 text-sm text-stone-500">Signed in as {session?.user?.email}</p>
          <form onSubmit={changePassword} className="mt-5 grid max-w-2xl gap-4 sm:grid-cols-2">
            <Field label="New password">
              <input type="password" minLength={8} required className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password">
              <input type="password" minLength={8} required className={inputClass} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
            </Field>
            <div className="sm:col-span-2"><Button disabled={busy}>{busy ? 'Updating…' : 'Change password'}</Button></div>
          </form>
        </Card>

        {isManagedUser ? (
          <Card>
            <h2 className="text-lg font-bold">My access</h2>
            <p className="mt-1 text-sm text-stone-500">Permissions are managed by the owner for {managedPerson.name}.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {[
                ['Account enabled', access.enabled], ['View balance', access.viewBalance],
                ['View handouts', access.viewHandouts], ['View expenses', access.viewExpenses],
                ['Record expenses', access.addExpenses],
              ].map(([label, enabled]) => (
                <div key={label} className="flex items-center justify-between rounded-xl border border-stone-200 px-4 py-3 text-sm">
                  <span>{label}</span><span className={enabled ? 'font-semibold text-green-700' : 'text-stone-400'}>{enabled ? 'Enabled' : 'Disabled'}</span>
                </div>
              ))}
            </div>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold">People access</h2><p className="mt-1 text-sm text-stone-500">Control exactly what each linked account can see and do.</p></div>
                <Button onClick={savePeopleAccess} disabled={busy}>{busy ? 'Saving…' : 'Save access'}</Button>
              </div>
              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                {accessRows.map((person) => (
                  <div key={person.id} className="rounded-2xl border border-stone-200 p-4">
                    <div className="mb-2 flex items-center justify-between"><div><div className="font-bold">{person.name}</div><div className="text-xs text-stone-500">{person.account_email || 'No account email assigned'}</div></div><span className={`rounded-full px-2 py-1 text-xs font-semibold ${person.account_user_id ? 'bg-green-100 text-green-700' : 'bg-stone-100 text-stone-500'}`}>{person.account_user_id ? 'Linked' : 'Not linked'}</span></div>
                    <Switch checked={person.access_enabled} onChange={(value) => updateAccess(person.id, 'access_enabled', value)} label="Account access" description="Master switch for this person." />
                    <div className="divide-y divide-stone-100 pl-3">
                      <Switch disabled={!person.access_enabled} checked={person.can_view_balance} onChange={(value) => updateAccess(person.id, 'can_view_balance', value)} label="View balance" />
                      <Switch disabled={!person.access_enabled} checked={person.can_view_handouts} onChange={(value) => updateAccess(person.id, 'can_view_handouts', value)} label="View money received" />
                      <Switch disabled={!person.access_enabled} checked={person.can_view_expenses} onChange={(value) => updateAccess(person.id, 'can_view_expenses', value)} label="View expense history" />
                      <Switch disabled={!person.access_enabled} checked={person.can_add_expenses} onChange={(value) => updateAccess(person.id, 'can_add_expenses', value)} label="Record expenses" />
                    </div>
                  </div>
                ))}
                {accessRows.length === 0 && <p className="text-sm text-stone-500">Add people first, then return here to configure their access.</p>}
              </div>
            </Card>

            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold">Category presets</h2><p className="mt-1 text-sm text-stone-500">Customize the fixed categories and suggested subcategories used in expense forms.</p></div>
                <Button onClick={saveCategorySettings} disabled={busy}>{busy ? 'Saving…' : 'Save presets'}</Button>
              </div>
              <div className="mt-5 flex max-w-xl gap-2">
                <input className={inputClass} value={newCategory} onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCategory() } }} placeholder="New category" />
                <Button type="button" variant="secondary" onClick={addCategory}>Add</Button>
              </div>
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                {categories.map((category) => (
                  <div key={category} className="rounded-2xl border border-stone-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-bold">{category}</div>
                      {category !== 'Other' && <button onClick={() => setCategories(categories.filter((item) => item !== category))} className="text-xs font-semibold text-red-600 hover:underline">Remove</button>}
                    </div>
                    <div className="mt-3 space-y-2">
                      {(subcategories[category] || []).map((subcategory, index) => (
                        <div key={index} className="flex gap-2"><input className={inputClass} value={subcategory} onChange={(event) => updateSubcategory(category, index, event.target.value)} placeholder="Subcategory" /><button type="button" onClick={() => setSubcategories({ ...subcategories, [category]: subcategories[category].filter((_, itemIndex) => itemIndex !== index) })} className="px-2 text-red-600">×</button></div>
                      ))}
                      <button type="button" onClick={() => addSubcategory(category)} className="text-sm font-semibold text-blue-700 hover:underline">+ Add subcategory</button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
