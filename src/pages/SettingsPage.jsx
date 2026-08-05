import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
  const { people, peopleManagers, refresh, userId, isManagedUser, isDelegatedAdmin, managedPerson, settings, access, preferences } = useData()
  const [accessRows, setAccessRows] = useState([])
  const [categories, setCategories] = useState([])
  const [subcategories, setSubcategories] = useState({})
  const [newCategory, setNewCategory] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [managerEmails, setManagerEmails] = useState({})
  const [spreadsheetId, setSpreadsheetId] = useState('')

  useEffect(() => {
    const managedIds = new Set(peopleManagers.filter((link) => link.manager_user_id === userId && link.active).map((link) => link.person_id))
    setAccessRows(people.filter((person) => person.user_id === userId || managedIds.has(person.id)).map((person) => ({ ...person, originalAccountEmail: person.account_email || '' })))
  }, [people, peopleManagers, userId])

  useEffect(() => {
    setCategories(settings.categories || [])
    setSubcategories(settings.subcategories || {})
  }, [settings])

  useEffect(() => { setSpreadsheetId(preferences.googleSheetId || '') }, [preferences.googleSheetId])

  function updateAccess(id, field, value) {
    setAccessRows((rows) => rows.map((row) => row.id === id ? { ...row, [field]: value } : row))
  }

  async function savePeopleAccess() {
    setBusy(true)
    setError(null)
    setNotice(null)
    for (const person of accessRows) {
      const normalizedEmail = person.access_enabled ? (person.account_email || '').trim().toLowerCase() : null
      const { error: updateError } = await supabase.from('people').update({
        account_email: normalizedEmail || null,
        account_user_id: normalizedEmail === person.originalAccountEmail ? person.account_user_id : null,
        access_enabled: Boolean(normalizedEmail && person.access_enabled),
        can_view_balance: person.can_view_balance,
        can_view_handouts: person.can_view_handouts,
        can_view_expenses: person.can_view_expenses,
        can_add_expenses: person.can_add_expenses,
        can_scan_receipts: person.can_scan_receipts,
        is_admin: person.is_admin,
        can_manage_people: person.can_manage_people,
        position: person.position?.trim() || 'Member',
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

  async function addCoManager(person) {
    const email = (managerEmails[person.id] || '').trim().toLowerCase()
    if (!email) return
    setBusy(true)
    setError(null)
    const { error: shareError } = await supabase.from('people_managers').upsert({
      person_id: person.id,
      owner_user_id: person.user_id,
      manager_email: email,
      active: true,
    }, { onConflict: 'person_id,manager_email' })
    setBusy(false)
    if (shareError) return setError(shareError.message)
    setManagerEmails((values) => ({ ...values, [person.id]: '' }))
    await refresh()
    setNotice(`Management access shared with ${email}.`)
  }

  async function removeCoManager(link) {
    setBusy(true)
    setError(null)
    const { error: removeError } = await supabase.from('people_managers').delete().eq('id', link.id)
    setBusy(false)
    if (removeError) return setError(removeError.message)
    await refresh()
    setNotice('Co-manager removed. Existing financial records were not changed.')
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
    const cleanedCategories = [...new Set(categories.map((category) => category.trim()).filter(Boolean))]
    const { error: saveError } = await supabase.from('user_settings').upsert({
      user_id: userId,
      categories: cleanedCategories,
      subcategories: cleanedSubcategories,
      updated_at: new Date().toISOString(),
    })
    if (saveError) { setBusy(false); return setError(saveError.message) }
    const { error: clearError } = await supabase.from('finance_categories').delete().eq('user_id', userId)
    if (clearError) { setBusy(false); return setError(clearError.message) }
    const { data: savedCategories, error: categoryError } = await supabase.from('finance_categories').insert(
      cleanedCategories.map((name, index) => ({ user_id: userId, name, sort_order: index })),
    ).select('id, name')
    if (categoryError) { setBusy(false); return setError(categoryError.message) }
    const subcategoryRows = savedCategories.flatMap((category) => (cleanedSubcategories[category.name] || []).map((name, index) => ({
      user_id: userId, category_id: category.id, name, sort_order: index,
    })))
    if (subcategoryRows.length) {
      const { error: subcategoryError } = await supabase.from('finance_subcategories').insert(subcategoryRows)
      if (subcategoryError) { setBusy(false); return setError(subcategoryError.message) }
    }
    setBusy(false)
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

  async function setHideMoneyOnHand(value) {
    setBusy(true)
    setError(null)
    const { error: saveError } = await supabase.from('user_settings').upsert({
      user_id: userId,
      hide_money_on_hand: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    setBusy(false)
    if (saveError) return setError(saveError.message)
    await refresh()
    setNotice(value ? 'Money-on-hand amounts are hidden.' : 'Money-on-hand amounts are visible.')
  }

  async function signOut() {
    await supabase.auth.signOut()
  }

  async function syncGoogleSheet(direction) {
    if (!spreadsheetId.trim()) return setError('Enter the Google spreadsheet ID first.')
    setBusy(true); setError(null); setNotice(null)
    try {
      const response = await fetch('/api/google-sheets', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ spreadsheetId: spreadsheetId.trim(), direction }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Google Sheets sync failed.')
      await refresh()
      setNotice(direction === 'pull' ? `Imported ${result.importedRows || 0} rows from Google Sheets.` : 'Google Sheets updated from Steward Financing.')
    } catch (syncError) { setError(syncError.message) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader
        title="Finance Settings"
        subtitle="Manage finance accounts, people permissions, privacy, and expense presets."
        action={(!isManagedUser || isDelegatedAdmin) && <Link to="/people"><Button>+ Add or manage people</Button></Link>}
      />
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
          <div className="mt-5 max-w-2xl border-t border-stone-100 pt-4">
            <Switch checked={preferences.hideMoneyOnHand} onChange={setHideMoneyOnHand} disabled={busy} label="Hide money on hand" description="Mask your balance on the dashboard, navigation, and people cards." />
          </div>
        </Card>

        {isManagedUser && (
          <Card>
            <h2 className="text-lg font-bold">My access</h2>
            <p className="mt-1 text-sm text-stone-500">Permissions are managed by the owner for {managedPerson.name}.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {[
                ['Account enabled', access.enabled], ['View balance', access.viewBalance],
                ['View handouts', access.viewHandouts], ['View expenses', access.viewExpenses],
                ['Record expenses', access.addExpenses],
                ['Scan receipts', access.scanReceipts], ['Manage people', access.managePeople],
                ['Finance superadmin', access.admin],
              ].map(([label, enabled]) => (
                <div key={label} className="flex items-center justify-between rounded-xl border border-stone-200 px-4 py-3 text-sm">
                  <span>{label}</span><span className={enabled ? 'font-semibold text-green-700' : 'text-stone-400'}>{enabled ? 'Enabled' : 'Disabled'}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        {(!isManagedUser || isDelegatedAdmin) && (
          <>
            <Card>
              <h2 className="text-lg font-bold">Google Sheets synchronization</h2>
              <p className="mt-1 text-sm text-stone-500">Two-way manual sync keeps edits deliberate: push app data to the sheet, or pull reviewed sheet edits into the app.</p>
              <div className="mt-4 grid max-w-3xl gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <Field label="Spreadsheet ID"><input className={inputClass} value={spreadsheetId} onChange={(event) => setSpreadsheetId(event.target.value)} placeholder="From docs.google.com/spreadsheets/d/SPREADSHEET_ID" /></Field>
                <Button variant="secondary" disabled={busy} onClick={() => syncGoogleSheet('pull')}>Pull from Sheet</Button>
                <Button disabled={busy} onClick={() => syncGoogleSheet('push')}>Push to Sheet</Button>
              </div>
              <p className="mt-3 text-xs text-stone-500">Share the spreadsheet with the configured Google service-account email. Pulling never deletes app rows; it updates matching IDs and creates rows with blank IDs.</p>
              {preferences.googleSheetLastSyncAt && <p className="mt-2 text-xs font-medium text-green-700">Last synchronized {new Date(preferences.googleSheetLastSyncAt).toLocaleString()}</p>}
            </Card>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold">People access</h2><p className="mt-1 text-sm text-stone-500">Create or link finance accounts, control access, and appoint Finance Superadmins.</p></div>
                <Button onClick={savePeopleAccess} disabled={busy}>{busy ? 'Saving…' : 'Save access'}</Button>
              </div>
              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                {accessRows.map((person) => (
                  <div key={person.id} className="rounded-2xl border border-stone-200 p-4">
                    <div className="mb-2 flex items-center justify-between"><div><div className="font-bold">{person.name}</div><div className="text-xs text-stone-500">{person.account_email || 'No account email assigned'}</div></div><span className={`rounded-full px-2 py-1 text-xs font-semibold ${person.user_id !== userId ? 'bg-violet-100 text-violet-700' : person.account_user_id ? 'bg-green-100 text-green-700' : 'bg-stone-100 text-stone-500'}`}>{person.user_id !== userId ? 'Co-managed' : person.account_user_id ? 'Linked' : 'Not linked'}</span></div>
                    <Switch checked={person.access_enabled} onChange={(value) => updateAccess(person.id, 'access_enabled', value)} label="Account access" description="Master switch for this person." />
                    {person.access_enabled && <Field label="Finance account email"><input type="email" className={inputClass} value={person.account_email || ''} onChange={(event) => updateAccess(person.id, 'account_email', event.target.value)} placeholder="person@example.com" /><span className="mt-1 block text-xs text-stone-500">The person signs up or signs in with this email; existing finance data remains attached to this person.</span></Field>}
                    <div className="divide-y divide-stone-100 pl-3">
                      <Switch disabled={!person.access_enabled} checked={person.can_view_balance} onChange={(value) => updateAccess(person.id, 'can_view_balance', value)} label="View balance" />
                      <Switch disabled={!person.access_enabled} checked={person.can_view_handouts} onChange={(value) => updateAccess(person.id, 'can_view_handouts', value)} label="View money received" />
                      <Switch disabled={!person.access_enabled} checked={person.can_view_expenses} onChange={(value) => updateAccess(person.id, 'can_view_expenses', value)} label="View expense history" />
                      <Switch disabled={!person.access_enabled} checked={person.can_add_expenses} onChange={(value) => updateAccess(person.id, 'can_add_expenses', value)} label="Record expenses" />
                      <Switch disabled={!person.access_enabled} checked={person.can_scan_receipts} onChange={(value) => updateAccess(person.id, 'can_scan_receipts', value)} label="Scan receipts for this person" description="Show receipt camera/upload access in their finance account." />
                      <Switch disabled={!person.access_enabled} checked={person.is_admin} onChange={(value) => updateAccess(person.id, 'is_admin', value)} label="Finance superadmin" description="Give this linked account its own finance-management workspace." />
                      <Switch disabled={!person.access_enabled || !person.is_admin} checked={person.can_manage_people} onChange={(value) => updateAccess(person.id, 'can_manage_people', value)} label="Manage own and co-managed people" description="Reveal People, receipt scanning, and access-management features for this superadmin." />
                    </div>
                    <Field label="Position label"><input className={inputClass} value={person.position || ''} onChange={(event) => updateAccess(person.id, 'position', event.target.value)} /></Field>
                    {person.user_id === userId && (
                      <div className="mt-4 border-t border-stone-100 pt-4">
                        <div className="text-sm font-bold">Co-managers</div>
                        <p className="mb-2 text-xs text-stone-500">Sync this same person and their existing history with another Finance Superadmin account.</p>
                        {peopleManagers.filter((link) => link.person_id === person.id).map((link) => (
                          <div key={link.id} className="mb-2 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs">
                            <span>{link.manager_email} {link.manager_user_id ? '· Synced' : '· Awaiting sign-in'}</span>
                            <button type="button" className="font-semibold text-red-600" onClick={() => removeCoManager(link)}>Remove</button>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <input type="email" className={inputClass} value={managerEmails[person.id] || ''} onChange={(event) => setManagerEmails((values) => ({ ...values, [person.id]: event.target.value }))} placeholder="admin@example.com" />
                          <Button type="button" variant="secondary" disabled={busy} onClick={() => addCoManager(person)}>Share</Button>
                        </div>
                      </div>
                    )}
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
        <div className="pb-24 pt-3 lg:hidden">
          <Button variant="danger" className="w-full" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    </div>
  )
}
