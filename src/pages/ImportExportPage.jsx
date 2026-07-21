import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import {
  exportWorkbook, exportTemplateWorkbook, IMPORT_TARGETS, inspectWorkbook,
  mapSheetRows, parseWorkbook,
} from '../lib/excel'
import { PageHeader, Card, Button, ErrorNote, Field, inputClass, Modal } from '../components/ui'

const EMPTY_IMPORT = {
  transactions: [], people: [], handouts: [], personExpenses: [], receipts: [],
}

const TARGET_LABELS = {
  transactions: 'Transactions',
  people: 'People',
  handouts: 'Handouts',
  personExpenses: 'Person expenses',
  receipts: 'Receipts',
}

const FIELD_LABELS = {
  id: 'Database ID (optional)', date: 'Date', receipt_date: 'Receipt date', type: 'Type',
  amount: 'Amount', total: 'Total', category: 'Category', subcategories_text: 'Subcategories',
  description: 'Description', name: 'Name', note: 'Note', person_name: 'Person name',
  vendor: 'Vendor', items_text: 'Receipt items',
}

function autoMapping(headers, target) {
  const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '')
  return Object.fromEntries(IMPORT_TARGETS[target].map((field) => {
    const aliases = [field, FIELD_LABELS[field] || field]
    if (field === 'person_name') aliases.push('person', 'employee', 'recipient')
    if (field === 'amount') aliases.push('value', 'cost', 'expense')
    if (field === 'receipt_date') aliases.push('date')
    const match = headers.find((header) => aliases.some((alias) => normalize(header) === normalize(alias)))
    return [field, match || '']
  }))
}

export default function ImportExportPage() {
  const data = useData()
  const { refresh, userId } = data
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [mapper, setMapper] = useState(null)
  const fileInput = useRef(null)

  async function upsertRows(table, rows) {
    const withId = rows.filter((row) => row.id)
    const withoutId = rows.filter((row) => !row.id).map(({ id, ...rest }) => rest)
    if (withId.length) {
      const { error: upsertError } = await supabase.from(table).upsert(withId)
      if (upsertError) throw new Error(`${table}: ${upsertError.message}`)
    }
    if (withoutId.length) {
      const { error: insertError } = await supabase.from(table).insert(withoutId)
      if (insertError) throw new Error(`${table}: ${insertError.message}`)
    }
    return rows.length
  }

  async function importParsed(parsed) {
    const peopleRows = parsed.people.map((person) => ({ ...person, user_id: userId }))
    const namesInUse = new Set(
      [...parsed.handouts, ...parsed.personExpenses].map((row) => row.person_name),
    )
    const knownNames = new Set([...data.people.map((person) => person.name), ...peopleRows.map((person) => person.name)])
    for (const name of namesInUse) {
      if (name && !knownNames.has(name)) peopleRows.push({ id: null, name, note: null, user_id: userId })
    }
    const peopleCount = await upsertRows('people', peopleRows)
    const { data: allPeople, error: peopleError } = await supabase.from('people').select('id, name')
    if (peopleError) throw peopleError
    const idByName = Object.fromEntries(allPeople.map((person) => [person.name, person.id]))

    const receiptsCount = await upsertRows('receipts', parsed.receipts.map((row) => ({ ...row, user_id: userId })))
    const transactionCount = await upsertRows('transactions', parsed.transactions.map((row) => ({ ...row, user_id: userId })))
    const handoutCount = await upsertRows('handouts', parsed.handouts.filter((row) => idByName[row.person_name]).map(({ person_name, ...row }) => ({ ...row, person_id: idByName[person_name], user_id: userId })))
    const expenseCount = await upsertRows('person_expenses', parsed.personExpenses.filter((row) => idByName[row.person_name]).map(({ person_name, ...row }) => ({ ...row, person_id: idByName[person_name], user_id: userId })))

    setResult(`Imported ${transactionCount} transactions, ${receiptsCount} receipts, ${peopleCount} people, ${handoutCount} handouts, and ${expenseCount} person expenses.`)
    await refresh()
  }

  async function runTask(task) {
    setBusy(true)
    setError(null)
    try { await task() } catch (taskError) { setError(taskError.message) } finally { setBusy(false) }
  }

  async function onImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    await runTask(async () => {
      setResult(null)
      const sheets = await inspectWorkbook(file)
      const standardNames = new Set(['Transactions', 'People', 'Handouts', 'PersonExpenses', 'Receipts'])
      if (sheets.some((sheet) => standardNames.has(sheet.name))) {
        await importParsed(await parseWorkbook(file))
        return
      }
      const firstSheet = sheets[0]
      if (!firstSheet) throw new Error('The workbook has no readable worksheets.')
      const target = 'transactions'
      setMapper({ sheets, sheetIndex: 0, target, mapping: autoMapping(firstSheet.headers, target) })
    })
  }

  function changeMapper(patch) {
    const next = { ...mapper, ...patch }
    const sheet = next.sheets[next.sheetIndex]
    if (patch.target || patch.sheetIndex !== undefined) next.mapping = autoMapping(sheet.headers, next.target)
    setMapper(next)
  }

  async function confirmMapping() {
    await runTask(async () => {
      const sheet = mapper.sheets[mapper.sheetIndex]
      const rows = mapSheetRows(sheet, mapper.target, mapper.mapping)
      if (!rows.length) throw new Error('No valid rows were found with this mapping.')
      await importParsed({ ...EMPTY_IMPORT, [mapper.target]: rows })
      setMapper(null)
    })
  }

  const currentSheet = mapper?.sheets[mapper.sheetIndex]

  return (
    <div>
      <PageHeader title="Import / Export" subtitle="Back up your records, download a clean template, or map any workbook to Steward Financing." />
      <ErrorNote>{error}</ErrorNote>
      {result && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{result}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <h2 className="mb-2 font-semibold">Export current data</h2>
          <p className="mb-4 text-sm text-stone-600">Download a complete five-sheet backup that can be safely re-imported.</p>
          <Button onClick={() => runTask(() => exportWorkbook(data))} disabled={busy}>Download backup</Button>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Download import template</h2>
          <p className="mb-4 text-sm text-stone-600">Start with headers that exactly match the database tables, plus an import guide.</p>
          <Button variant="secondary" onClick={() => runTask(exportTemplateWorkbook)} disabled={busy}>Download blank template</Button>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Import Excel workbook</h2>
          <p className="mb-4 text-sm text-stone-600">Standard templates import directly. Different layouts open a mapping screen before any data is saved.</p>
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? 'Working…' : 'Choose .xlsx file'}</Button>
          <input ref={fileInput} type="file" accept=".xlsx" className="hidden" onChange={onImport} />
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="mb-2 font-semibold">Safe import rules</h2>
        <ul className="list-inside list-disc space-y-1 text-sm text-stone-600">
          <li>Keep an existing database ID to update that row; leave it blank to insert a new row.</li>
          <li>Dates should be Excel dates or use YYYY-MM-DD.</li>
          <li>Separate multiple subcategories with semicolons.</li>
          <li>For custom files, review the preview and confirm each source-column match.</li>
        </ul>
      </Card>

      {mapper && currentSheet && (
        <Modal title="Match Excel columns" onClose={() => setMapper(null)} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Source sheet">
              <select className={inputClass} value={mapper.sheetIndex} onChange={(event) => changeMapper({ sheetIndex: Number(event.target.value) })}>
                {mapper.sheets.map((sheet, index) => <option key={sheet.name} value={index}>{sheet.name}</option>)}
              </select>
            </Field>
            <Field label="Import into table">
              <select className={inputClass} value={mapper.target} onChange={(event) => changeMapper({ target: event.target.value })}>
                {Object.entries(TARGET_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {IMPORT_TARGETS[mapper.target].map((field) => (
              <Field key={field} label={FIELD_LABELS[field] || field}>
                <select className={inputClass} value={mapper.mapping[field] || ''} onChange={(event) => setMapper({ ...mapper, mapping: { ...mapper.mapping, [field]: event.target.value } })}>
                  <option value="">Do not import</option>
                  {currentSheet.headers.map((header) => <option key={header}>{header}</option>)}
                </select>
              </Field>
            ))}
          </div>

          <div className="mt-5 overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full text-xs">
              <thead><tr className="bg-stone-50">{currentSheet.headers.map((header) => <th key={header} className="p-2 text-left font-semibold">{header}</th>)}</tr></thead>
              <tbody>{currentSheet.rows.slice(0, 3).map((row, index) => <tr key={index} className="border-t border-stone-100">{currentSheet.headers.map((header) => <td key={header} className="max-w-40 truncate p-2">{row[header]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-stone-500">Previewing up to 3 of {currentSheet.rows.length} rows. Nothing is imported until you confirm.</p>

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMapper(null)}>Cancel</Button>
            <Button onClick={confirmMapping} disabled={busy}>{busy ? 'Importing…' : `Confirm ${TARGET_LABELS[mapper.target]} import`}</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
