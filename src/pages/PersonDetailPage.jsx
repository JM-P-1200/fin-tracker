import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { formatMoney, formatDate, todayISO, DEFAULT_CATEGORIES } from '../lib/format'
import { StatTile } from '../components/charts'
import {
  PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote,
} from '../components/ui'
import CategoryFields, {
  categoryFormDefaults, cleanSubcategories, cleanSubcategoryBreakdown, resolveCategory,
} from '../components/CategoryFields'
import ProjectField from '../components/ProjectField'

export default function PersonDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { totals, handouts, personExpenses, refresh, userId, isManagedUser, access } = useData()
  const person = totals.perPerson.find((p) => p.id === id)
  const [error, setError] = useState(null)
  const [addingExpense, setAddingExpense] = useState(false)
  const [form, setForm] = useState({
    amount: '', date: todayISO(), description: '', project_id: '', ...categoryFormDefaults(DEFAULT_CATEGORIES[0]),
  })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (searchParams.get('new') === 'expense' && (!isManagedUser || (access.enabled && access.addExpenses))) {
      setAddingExpense(true)
      setSearchParams({}, { replace: true })
    }
  }, [access.addExpenses, access.enabled, isManagedUser, searchParams, setSearchParams])

  if (!person) {
    return (
      <EmptyState>
        Person not found. <Link to="/people" className="underline">Back to People</Link>
      </EmptyState>
    )
  }

  if (isManagedUser && !access.enabled) {
    return (
      <EmptyState>
        Your Steward Financing access is currently paused by the account owner.{' '}
        <Link to="/finance-settings" className="font-semibold text-blue-700 underline">Open Finance Settings</Link>
      </EmptyState>
    )
  }

  const personHandouts = handouts.filter((h) => h.person_id === id)
  const personSpends = personExpenses.filter((e) => e.person_id === id)

  const history = [
    ...personHandouts.map((h) => ({ ...h, kind: 'handout' })),
    ...personSpends.map((e) => ({ ...e, kind: 'expense' })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

  async function addExpense(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    if (cleanSubcategoryBreakdown(form).reduce((sum, item) => sum + item.amount, 0) > Number(form.amount)) {
      setBusy(false)
      return setError('Subcategory amounts cannot exceed the total expense amount.')
    }
    const { error: err } = await supabase.from('person_expenses').insert({
      user_id: person.user_id,
      person_id: id,
      amount: Number(form.amount),
      date: form.date,
      category: resolveCategory(form),
      subcategories: cleanSubcategories(form),
      subcategory_breakdown: cleanSubcategoryBreakdown(form),
      description: form.description.trim() || null,
      project_id: form.project_id || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    setAddingExpense(false)
    setForm({
      amount: '', date: todayISO(), description: '', project_id: '', ...categoryFormDefaults(DEFAULT_CATEGORIES[0]),
    })
    refresh()
  }

  async function removeEntry(entry) {
    if (!window.confirm('Delete this entry?')) return
    const table = entry.kind === 'handout' ? 'handouts' : 'person_expenses'
    const { error: err } = await supabase.from(table).delete().eq('id', entry.id)
    if (err) return setError(err.message)
    refresh()
  }

  async function removePerson() {
    const isZero = Math.abs(Number(person.balance)) < 0.005
    const message = isZero
      ? `Delete ${person.name} permanently? Their balance is zero, so their related records will also be deleted.`
      : `Archive ${person.name}? Their ${formatMoney(person.balance)} balance and all history will be preserved.`
    if (!window.confirm(message)) return
    const operation = isZero
      ? supabase.from('people').delete().eq('id', id)
      : supabase.from('people').update({ archived_at: new Date().toISOString(), access_enabled: false }).eq('id', id)
    const { error: err } = await operation
    if (err) return setError(err.message)
    navigate('/people')
    refresh()
  }

  return (
    <div>
      <PageHeader
        title={person.name}
        subtitle={`${person.position || 'Member'} · ${person.note || 'Handout and spending history.'}`}
        action={
          <div className="flex gap-2">
            {(!isManagedUser || (access.enabled && access.addExpenses)) && <Button onClick={() => setAddingExpense(true)}>+ Record their expense</Button>}
            {(!isManagedUser || access.scanReceipts) && <Link to={`/receipts?person=${person.id}`}><Button variant="secondary">Scan receipt</Button></Link>}
            {person.user_id === userId && <Button variant="danger" onClick={removePerson}>{Math.abs(Number(person.balance)) < 0.005 ? 'Delete person' : 'Archive person'}</Button>}
          </div>
        }
      />
      <ErrorNote>{error}</ErrorNote>

      {(!isManagedUser || access.viewBalance) && <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Total given" value={person.given} support="All money handed over" />
        <StatTile label="Total spent" value={person.spent} support="What they've used so far" />
        <StatTile
          label="Balance on their hands"
          value={person.balance}
          negative={person.balance < 0}
          support={person.balance < 0 ? 'They spent more than given!' : 'Unspent money they hold'}
        />
      </div>}

      <Card className="mt-6 overflow-x-auto p-0">
        {isManagedUser && !access.viewHandouts && !access.viewExpenses ? (
          <p className="p-6 text-center text-sm text-stone-500">Expense and handout history access is disabled by the account owner.</p>
        ) : history.length === 0 ? (
          <p className="p-6 text-center text-sm text-stone-500">
            Nothing recorded yet. Give money from the People page, or record an expense here.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Type</th>
                <th className="p-3 font-medium">Details</th>
                <th className="p-3 text-right font-medium">Amount</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={`${entry.kind}-${entry.id}`} className="border-b border-stone-100 last:border-0">
                  <td className="p-3 whitespace-nowrap">{formatDate(entry.date)}</td>
                  <td className="p-3">
                    {entry.kind === 'handout' ? (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                        Received
                      </span>
                    ) : (
                      <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700">
                        Spent{entry.category ? ` · ${entry.category}` : ''}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-stone-600">
                    <div>{entry.kind === 'handout' ? entry.note || '—' : entry.description || '—'}</div>
                    {entry.kind === 'expense' && entry.subcategories?.length > 0 && (
                      <div className="mt-1 text-xs text-stone-400">{entry.subcategories.join(' · ')}</div>
                    )}
                  </td>
                  <td
                    className={`p-3 text-right font-medium tabular-nums ${
                      entry.kind === 'handout' ? 'text-green-800' : ''
                    }`}
                  >
                    {entry.kind === 'handout' ? '+' : '−'}
                    {formatMoney(entry.amount)}
                  </td>
                  <td className="p-3 text-right">
                    {!isManagedUser && (
                      <button
                        onClick={() => removeEntry(entry)}
                        className="text-red-700 underline-offset-2 hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {addingExpense && (
        <Modal title={`Record ${person.name}'s expense`} onClose={() => setAddingExpense(false)}>
          <form onSubmit={addExpense} className="space-y-3">
            <Field label="Amount">
              <input
                type="number" step="0.01" min="0.01" required className={inputClass}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Date">
              <input
                type="date" className={inputClass} value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <CategoryFields value={form} onChange={setForm} />
            <ProjectField value={form.project_id} onChange={(project_id) => setForm({ ...form, project_id })} />
            <Field label="What was it for? (optional)">
              <input
                className={inputClass} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. market — vegetables and rice"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setAddingExpense(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
