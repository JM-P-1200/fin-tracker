import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { formatMoney, todayISO } from '../lib/format'
import {
  PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote,
} from '../components/ui'

export default function PeoplePage() {
  const { totals, peopleManagers, projects, refresh, userId, preferences } = useData()
  const managedIds = new Set(peopleManagers.filter((link) => link.manager_user_id === userId && link.active).map((link) => link.person_id))
  const managedPeople = totals.perPerson.filter((person) => person.user_id === userId || managedIds.has(person.id))
  const [showArchived, setShowArchived] = useState(false)
  const visiblePeople = managedPeople.filter((person) => showArchived ? person.archived_at : !person.archived_at)
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [position, setPosition] = useState('Member')
  const [accountEmail, setAccountEmail] = useState('')
  const [enableAccess, setEnableAccess] = useState(false)
  const [managing, setManaging] = useState(null)
  const [handoutFor, setHandoutFor] = useState(null) // person row
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [handoutNote, setHandoutNote] = useState('')
  const [projectId, setProjectId] = useState('')
  const [busy, setBusy] = useState(false)

  async function addPerson(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase
      .from('people')
      .insert({
        user_id: userId,
        name: name.trim(),
        note: note.trim() || null,
        position: position.trim() || 'Member',
        account_email: enableAccess ? accountEmail.trim().toLowerCase() : null,
        access_enabled: enableAccess,
      })
    setBusy(false)
    if (err) return setError(err.message)
    setAdding(false)
    setName('')
    setNote('')
    setPosition('Member')
    setAccountEmail('')
    setEnableAccess(false)
    refresh()
  }

  async function saveAccess(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const email = managing.access_enabled ? managing.account_email?.trim().toLowerCase() : null
    const { error: err } = await supabase.from('people').update({
      account_email: email || null,
      access_enabled: Boolean(email && managing.access_enabled),
      account_user_id: email === managing.originalEmail ? managing.account_user_id : null,
      position: managing.position?.trim() || 'Member',
    }).eq('id', managing.id)
    setBusy(false)
    if (err) return setError(err.message)
    setManaging(null)
    refresh()
  }

  async function addHandout(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.from('handouts').insert({
      user_id: handoutFor.user_id,
      person_id: handoutFor.id,
      amount: Number(amount),
      date,
      project_id: projectId || null,
      note: handoutNote.trim() || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    setHandoutFor(null)
    setAmount('')
    setHandoutNote('')
    setProjectId('')
    refresh()
  }

  async function restorePerson(person) {
    setBusy(true)
    setError(null)
    const { error: restoreError } = await supabase.from('people').update({ archived_at: null }).eq('id', person.id)
    setBusy(false)
    if (restoreError) return setError(restoreError.message)
    await refresh()
  }

  return (
    <div>
      <PageHeader
        title="People"
        subtitle="Track money you hand to others — how much they got, spent, and still hold."
        action={<div className="flex gap-2"><Button variant="secondary" onClick={() => setShowArchived((value) => !value)}>{showArchived ? 'Active people' : `Archived (${managedPeople.filter((person) => person.archived_at).length})`}</Button><Button onClick={() => setAdding(true)}>+ Add person</Button></div>}
      />
      <ErrorNote>{error}</ErrorNote>

      {visiblePeople.length === 0 ? (
        <EmptyState>
          {showArchived ? 'No archived people.' : 'No active people yet. Add the person you hand money to, then record each handout.'}
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visiblePeople.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between">
                <div>
                  <Link to={`/people/${p.id}`} className="font-semibold hover:underline">
                    {p.name}
                  </Link>
                  {p.note && <div className="text-xs text-stone-500">{p.note}</div>}
                  <div className="mt-1 text-xs font-semibold text-blue-700">{p.position || 'Member'}</div>
                  {p.user_id !== userId && <div className="mt-1 inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">Co-managed</div>}
                  <div className="text-[11px] text-stone-400">Added {new Date(p.created_at).toLocaleString()}</div>
                </div>
                {p.archived_at ? <Button variant="secondary" disabled={busy} onClick={() => restorePerson(p)}>Restore</Button> : <Button variant="secondary" onClick={() => { setHandoutFor(p); setDate(todayISO()) }}>Give money</Button>}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-stone-500">Given</dt>
                  <dd className="font-medium tabular-nums">{formatMoney(p.given)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Spent</dt>
                  <dd className="font-medium tabular-nums">{formatMoney(p.spent)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">On hand</dt>
                  <dd className={`font-medium tabular-nums ${p.balance < 0 ? 'text-red-700' : ''}`}>
                    {preferences.hideMoneyOnHand ? '••••••' : formatMoney(p.balance)}
                  </dd>
                </div>
              </dl>
              <Link
                to={`/people/${p.id}`}
                className="mt-3 inline-block text-sm text-stone-600 underline-offset-2 hover:underline"
              >
                View history →
              </Link>
              {!p.archived_at && <button
                onClick={() => setManaging({ ...p, originalEmail: p.account_email })}
                className="ml-3 text-sm text-sky-700 underline-offset-2 hover:underline"
              >
                Manage access
              </button>}
              {!p.archived_at && <Link to={`/receipts?person=${p.id}`} className="ml-3 text-sm text-blue-700 underline-offset-2 hover:underline">
                Scan receipt
              </Link>}
            </Card>
          ))}
        </div>
      )}

      {adding && (
        <Modal title="Add person" onClose={() => setAdding(false)}>
          <form onSubmit={addPerson} className="space-y-3">
            <Field label="Name">
              <input
                className={inputClass}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ana, Kuya Jun, House helper"
              />
            </Field>
            <Field label="Note (optional)">
              <input
                className={inputClass}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. weekly market budget"
              />
            </Field>
            <Field label="Project / management allocation (optional)">
              <select className={inputClass} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {projects.filter((project) => project.status === 'active').map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </Field>
            <Field label="Position">
              <input className={inputClass} required value={position} onChange={(e) => setPosition(e.target.value)} placeholder="e.g. Staff, Family member, Manager" />
            </Field>
            <label className="flex items-center gap-2 rounded-lg border border-stone-200 p-3 text-sm">
              <input
                type="checkbox"
                checked={enableAccess}
                onChange={(e) => setEnableAccess(e.target.checked)}
              />
              Let this person access their own expenses and balance
            </label>
            {enableAccess && (
              <Field label="Their account email">
                <input
                  type="email"
                  required
                  className={inputClass}
                  value={accountEmail}
                  onChange={(e) => setAccountEmail(e.target.value)}
                  placeholder="person@example.com"
                />
              </Field>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Add person'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {managing && (
        <Modal title={`Account access · ${managing.name}`} onClose={() => setManaging(null)}>
          <form onSubmit={saveAccess} className="space-y-3">
            <label className="flex items-center gap-2 rounded-lg border border-stone-200 p-3 text-sm">
              <input
                type="checkbox"
                checked={managing.access_enabled}
                onChange={(e) => setManaging({ ...managing, access_enabled: e.target.checked })}
              />
              Access enabled
            </label>
            {managing.access_enabled && (
              <Field label="Account email">
                <input
                  type="email"
                  required
                  className={inputClass}
                  value={managing.account_email || ''}
                  onChange={(e) => setManaging({ ...managing, account_email: e.target.value })}
                />
              </Field>
            )}
            <Field label="Position">
              <input className={inputClass} required value={managing.position || ''} onChange={(e) => setManaging({ ...managing, position: e.target.value })} />
            </Field>
            <div className="rounded-lg bg-sky-50 p-3 text-xs leading-5 text-sky-900">
              Ask this person to open the Steward Financing login page and create an account with this exact email.
              Their account will automatically open a private view of only their balance and expenses.
            </div>
            {managing.account_user_id && (
              <p className="text-xs font-medium text-green-700">Account linked successfully.</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setManaging(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save access'}</Button>
            </div>
          </form>
        </Modal>
      )}

      {handoutFor && (
        <Modal title={`Give money to ${handoutFor.name}`} onClose={() => setHandoutFor(null)}>
          <form onSubmit={addHandout} className="space-y-3">
            <Field label="Amount">
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                className={inputClass}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field label="Date">
              <input
                type="date"
                className={inputClass}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Note (optional)">
              <input
                className={inputClass}
                value={handoutNote}
                onChange={(e) => setHandoutNote(e.target.value)}
                placeholder="e.g. grocery money for the week"
              />
            </Field>
            <p className="text-xs text-stone-500">
              This amount moves from your money on hand to {handoutFor.name}'s balance.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setHandoutFor(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Record handout'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
