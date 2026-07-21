import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { formatMoney, formatDate, todayISO, DEFAULT_CATEGORIES } from '../lib/format'
import {
  PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote,
} from '../components/ui'
import CategoryFields, {
  categoryFormDefaults, cleanSubcategories, cleanSubcategoryBreakdown, resolveCategory,
} from '../components/CategoryFields'

const TYPE_LABEL = {
  cash_in: { text: 'Cash in', cls: 'bg-green-100 text-green-800' },
  expense: { text: 'Expense', cls: 'bg-stone-200 text-stone-700' },
  adjustment: { text: 'Adjustment', cls: 'bg-blue-100 text-blue-800' },
}

const emptyForm = (type) => ({
  type,
  amount: '',
  date: todayISO(),
  ...categoryFormDefaults(type === 'expense' ? DEFAULT_CATEGORIES[0] : ''),
  description: '',
})

export default function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { transactions, refresh, userId } = useData()
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (searchParams.get('new') === 'expense') {
      setForm(emptyForm('expense'))
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    // Adjustments may be negative (to correct the balance downward).
    const amount = Number(form.amount)
    if (!amount || (form.type !== 'adjustment' && amount <= 0)) {
      setBusy(false)
      return setError('Enter an amount greater than zero.')
    }
    if (form.type === 'expense' && cleanSubcategoryBreakdown(form).reduce((sum, item) => sum + item.amount, 0) > amount) {
      setBusy(false)
      return setError('Subcategory amounts cannot exceed the total expense amount.')
    }
    const { error: err } = await supabase.from('transactions').insert({
      user_id: userId,
      type: form.type,
      amount,
      date: form.date,
      category: form.type === 'expense' ? resolveCategory(form) || null : null,
      subcategories: form.type === 'expense' ? cleanSubcategories(form) : [],
      subcategory_breakdown: form.type === 'expense' ? cleanSubcategoryBreakdown(form) : [],
      description: form.description.trim() || null,
    })
    setBusy(false)
    if (err) return setError(err.message)
    setForm(null)
    refresh()
  }

  async function remove(t) {
    if (t.receipt_id) {
      return setError('This expense came from a receipt — delete it on the Receipts page.')
    }
    if (!window.confirm('Delete this transaction?')) return
    const { error: err } = await supabase.from('transactions').delete().eq('id', t.id)
    if (err) return setError(err.message)
    refresh()
  }

  return (
    <div>
      <PageHeader
        title="Cash In / Out"
        subtitle="Record money you receive, personal expenses without a receipt, and balance corrections."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setForm(emptyForm('cash_in'))}>+ Cash in</Button>
            <Button variant="secondary" onClick={() => setForm(emptyForm('expense'))}>
              + Expense
            </Button>
            <Button variant="secondary" onClick={() => setForm(emptyForm('adjustment'))}>
              ± Adjustment
            </Button>
          </div>
        }
      />
      <ErrorNote>{error}</ErrorNote>

      {transactions.length === 0 ? (
        <EmptyState>
          Nothing yet. Start with a “Cash in” for the money you currently hold — that becomes
          your money on hand.
        </EmptyState>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Type</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 font-medium">Description</th>
                <th className="p-3 text-right font-medium">Amount</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => {
                const label = TYPE_LABEL[t.type]
                const signed =
                  t.type === 'expense' ? -Number(t.amount) : Number(t.amount)
                return (
                  <tr key={t.id} className="border-b border-stone-100 last:border-0">
                    <td className="p-3 whitespace-nowrap">{formatDate(t.date)}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${label.cls}`}>
                        {label.text}
                      </span>
                    </td>
                    <td className="p-3">
                      <div>{t.category || '—'}</div>
                      {t.subcategories?.length > 0 && (
                        <div className="mt-1 text-xs text-stone-400">{t.subcategories.join(' · ')}</div>
                      )}
                    </td>
                    <td className="max-w-[280px] truncate p-3 text-stone-600">
                      {t.description || '—'}
                    </td>
                    <td
                      className={`p-3 text-right font-medium tabular-nums ${
                        signed > 0 ? 'text-green-800' : ''
                      }`}
                    >
                      {signed > 0 ? '+' : ''}
                      {formatMoney(signed)}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => remove(t)}
                        className="text-red-700 underline-offset-2 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}

      {form && (
        <Modal
          title={
            form.type === 'cash_in'
              ? 'Record cash in'
              : form.type === 'expense'
                ? 'Record expense'
                : 'Balance adjustment'
          }
          onClose={() => setForm(null)}
        >
          <form onSubmit={save} className="space-y-3">
            <Field label={form.type === 'adjustment' ? 'Amount (negative to reduce)' : 'Amount'}>
              <input
                type="number"
                step="0.01"
                required
                className={inputClass}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Date">
              <input
                type="date"
                className={inputClass}
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            {form.type === 'expense' && <CategoryFields value={form} onChange={setForm} />}
            <Field label="Description (optional)">
              <input
                className={inputClass}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={
                  form.type === 'cash_in' ? 'e.g. salary, sold item' : 'e.g. jeepney fare'
                }
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
