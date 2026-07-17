import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { formatMoney, todayISO } from '../lib/format'
import {
  PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote,
} from '../components/ui'

export default function PeoplePage() {
  const { totals, refresh, userId } = useData()
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [handoutFor, setHandoutFor] = useState(null) // person row
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [handoutNote, setHandoutNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function addPerson(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase
      .from('people')
      .insert({ user_id: userId, name: name.trim(), note: note.trim() || null })
    setBusy(false)
    if (err) return setError(err.message)
    setAdding(false)
    setName('')
    setNote('')
    refresh()
  }

  async function addHandout(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.from('handouts').insert({
      user_id: userId,
      person_id: handoutFor.id,
      amount: Number(amount),
      date,
      note: handoutNote.trim() || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    setHandoutFor(null)
    setAmount('')
    setHandoutNote('')
    refresh()
  }

  return (
    <div>
      <PageHeader
        title="People"
        subtitle="Track money you hand to others — how much they got, spent, and still hold."
        action={<Button onClick={() => setAdding(true)}>+ Add person</Button>}
      />
      <ErrorNote>{error}</ErrorNote>

      {totals.perPerson.length === 0 ? (
        <EmptyState>
          No people yet. Add the person you hand money to, then record each handout.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {totals.perPerson.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between">
                <div>
                  <Link to={`/people/${p.id}`} className="font-semibold hover:underline">
                    {p.name}
                  </Link>
                  {p.note && <div className="text-xs text-stone-500">{p.note}</div>}
                </div>
                <Button variant="secondary" onClick={() => { setHandoutFor(p); setDate(todayISO()) }}>
                  Give money
                </Button>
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
                    {formatMoney(p.balance)}
                  </dd>
                </div>
              </dl>
              <Link
                to={`/people/${p.id}`}
                className="mt-3 inline-block text-sm text-stone-600 underline-offset-2 hover:underline"
              >
                View history →
              </Link>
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
