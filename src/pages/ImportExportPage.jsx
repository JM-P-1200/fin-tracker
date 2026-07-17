import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { exportWorkbook, parseWorkbook } from '../lib/excel'
import { PageHeader, Card, Button, ErrorNote } from '../components/ui'

export default function ImportExportPage() {
  const data = useData()
  const { refresh, userId } = data
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef(null)

  async function onExport() {
    setBusy(true)
    setError(null)
    try {
      await exportWorkbook(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Rows that came from an export carry their database id and are upserted
  // (safe to re-import the same file); rows added by hand in Excel have no
  // id and are inserted as new records.
  async function upsertRows(table, rows) {
    const withId = rows.filter((r) => r.id)
    const withoutId = rows.filter((r) => !r.id).map(({ id, ...rest }) => rest)
    if (withId.length) {
      const { error: err } = await supabase.from(table).upsert(withId)
      if (err) throw new Error(`${table}: ${err.message}`)
    }
    if (withoutId.length) {
      const { error: err } = await supabase.from(table).insert(withoutId)
      if (err) throw new Error(`${table}: ${err.message}`)
    }
    return rows.length
  }

  async function onImport(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const parsed = await parseWorkbook(file)

      // 1. People first — handouts and person expenses reference them by name.
      const peopleRows = parsed.people.map((p) => ({ ...p, user_id: userId }))
      // Also auto-create people that only appear on other sheets.
      const namesInUse = new Set(
        [...parsed.handouts, ...parsed.personExpenses].map((r) => r.person_name),
      )
      const knownNames = new Set([
        ...data.people.map((p) => p.name),
        ...peopleRows.map((p) => p.name),
      ])
      for (const name of namesInUse) {
        if (!knownNames.has(name)) peopleRows.push({ id: null, name, note: null, user_id: userId })
      }
      const peopleCount = await upsertRows('people', peopleRows)

      // Re-read people to resolve names -> ids for the reference sheets.
      const { data: allPeople, error: pErr } = await supabase.from('people').select('id, name')
      if (pErr) throw pErr
      const idByName = Object.fromEntries(allPeople.map((p) => [p.name, p.id]))

      const receiptsCount = await upsertRows(
        'receipts',
        parsed.receipts.map((r) => ({ ...r, user_id: userId })),
      )
      const txCount = await upsertRows(
        'transactions',
        parsed.transactions.map((t) => ({ ...t, user_id: userId })),
      )
      const handoutsCount = await upsertRows(
        'handouts',
        parsed.handouts
          .filter((h) => idByName[h.person_name])
          .map(({ person_name, ...h }) => ({
            ...h, person_id: idByName[person_name], user_id: userId,
          })),
      )
      const peCount = await upsertRows(
        'person_expenses',
        parsed.personExpenses
          .filter((x) => idByName[x.person_name])
          .map(({ person_name, ...x }) => ({
            ...x, person_id: idByName[person_name], user_id: userId,
          })),
      )

      setResult(
        `Imported ${txCount} transactions, ${receiptsCount} receipts, ${peopleCount} people, ` +
          `${handoutsCount} handouts, and ${peCount} person expenses.`,
      )
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Import / Export"
        subtitle="Back up everything to Excel, edit it there, and bring it back."
      />
      <ErrorNote>{error}</ErrorNote>
      {result && (
        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {result}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-2 text-sm font-semibold">Export to Excel</h2>
          <p className="mb-4 text-sm text-stone-600">
            Downloads an <code>.xlsx</code> workbook with five sheets — Transactions, People,
            Handouts, PersonExpenses, and Receipts. Use it as a backup or to analyze your data
            in Excel.
          </p>
          <Button onClick={onExport} disabled={busy}>
            {busy ? 'Working…' : '⬇️ Download .xlsx'}
          </Button>
        </Card>

        <Card>
          <h2 className="mb-2 text-sm font-semibold">Import from Excel</h2>
          <p className="mb-4 text-sm text-stone-600">
            Upload a workbook in the same layout as the export. Rows that keep their ID column
            update existing records (re-importing a backup is safe); rows with a blank ID are
            added as new. People referenced by name are created automatically.
          </p>
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={busy}>
            {busy ? 'Working…' : '⬆️ Upload .xlsx'}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={onImport}
          />
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="mb-2 text-sm font-semibold">Tips</h2>
        <ul className="list-inside list-disc space-y-1 text-sm text-stone-600">
          <li>Start by exporting once — the file shows the exact expected column layout.</li>
          <li>Dates should be real Excel dates or text in <code>YYYY-MM-DD</code> form.</li>
          <li>
            Transaction type must be <code>cash_in</code>, <code>expense</code>, or{' '}
            <code>adjustment</code>; anything else is imported as <code>expense</code>.
          </li>
          <li>Receipt images are not part of the workbook — only the extracted data.</li>
        </ul>
      </Card>
    </div>
  )
}
