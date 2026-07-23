import { todayISO } from './format'

// ExcelJS is ~1 MB minified — load it only when import/export is used.
const loadExcelJS = () => import('exceljs').then((m) => m.default ?? m)

// Sheet layouts. Column keys map 1:1 to database fields so a round trip
// (export -> edit -> import) preserves data.
export const SHEETS = {
  Transactions: [
    ['id', 'ID', 38],
    ['date', 'Date', 12],
    ['type', 'Type (cash_in | expense | adjustment)', 30],
    ['amount', 'Amount', 12],
    ['category', 'Category', 18],
    ['subcategories_text', 'Subcategories (; separated)', 28],
    ['subcategory_breakdown_text', 'Subcategory amounts (Name @ Amount; ...)', 42],
    ['description', 'Description', 40],
  ],
  People: [
    ['id', 'ID', 38],
    ['name', 'Name', 24],
    ['position', 'Position', 20],
    ['created_at', 'Date/time added', 24],
    ['note', 'Note', 40],
  ],
  Handouts: [
    ['id', 'ID', 38],
    ['date', 'Date', 12],
    ['person_name', 'Person', 24],
    ['amount', 'Amount', 12],
    ['note', 'Note', 40],
  ],
  PersonExpenses: [
    ['id', 'ID', 38],
    ['date', 'Date', 12],
    ['person_name', 'Person', 24],
    ['amount', 'Amount', 12],
    ['category', 'Category', 18],
    ['subcategories_text', 'Subcategories (; separated)', 28],
    ['subcategory_breakdown_text', 'Subcategory amounts (Name @ Amount; ...)', 42],
    ['description', 'Description', 40],
  ],
  Receipts: [
    ['id', 'ID', 38],
    ['receipt_date', 'Date', 12],
    ['vendor', 'Vendor', 26],
    ['total', 'Total', 12],
    ['category', 'Category', 18],
    ['subcategories_text', 'Subcategories (; separated)', 28],
    ['subcategory_breakdown_text', 'Subcategory amounts (Name @ Amount; ...)', 42],
    ['items_text', 'Items (name @ price; ...)', 50],
  ],
}

function addSheet(workbook, name, rows) {
  const sheet = workbook.addWorksheet(name)
  sheet.columns = SHEETS[name].map(([key, header, width]) => ({ key, header, width }))
  sheet.getRow(1).font = { bold: true }
  sheet.addRows(rows)
  return sheet
}

export async function exportWorkbook({ transactions, people, handouts, personExpenses, receipts }) {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  workbook.created = new Date()
  const personName = (id) => people.find((p) => p.id === id)?.name || ''

  addSheet(workbook, 'Transactions', transactions.map((t) => ({
    id: t.id, date: t.date, type: t.type, amount: Number(t.amount),
    category: t.category || '', subcategories_text: (t.subcategories || []).join('; '),
    subcategory_breakdown_text: breakdownText(t.subcategory_breakdown),
    description: t.description || '',
  })))
  addSheet(workbook, 'People', people.map((p) => ({
    id: p.id, name: p.name, position: p.position || 'Member', created_at: p.created_at || '', note: p.note || '',
  })))
  addSheet(workbook, 'Handouts', handouts.map((h) => ({
    id: h.id, date: h.date, person_name: personName(h.person_id),
    amount: Number(h.amount), note: h.note || '',
  })))
  addSheet(workbook, 'PersonExpenses', personExpenses.map((e) => ({
    id: e.id, date: e.date, person_name: personName(e.person_id),
    amount: Number(e.amount), category: e.category || '',
    subcategories_text: (e.subcategories || []).join('; '), description: e.description || '',
    subcategory_breakdown_text: breakdownText(e.subcategory_breakdown),
  })))
  addSheet(workbook, 'Receipts', receipts.map((r) => ({
    id: r.id, receipt_date: r.receipt_date, vendor: r.vendor || '',
    total: Number(r.total), category: r.category || '',
    subcategories_text: (r.subcategories || []).join('; '),
    subcategory_breakdown_text: breakdownText(r.subcategory_breakdown),
    items_text: (r.items || []).map((i) => `${i.name} @ ${i.price}`).join('; '),
  })))

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `steward-financing-${todayISO()}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}

export async function exportTemplateWorkbook() {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  workbook.created = new Date()
  Object.keys(SHEETS).forEach((name) => addSheet(workbook, name, []))
  const guide = workbook.addWorksheet('Import Guide')
  guide.columns = [
    { key: 'sheet', header: 'Sheet', width: 22 },
    { key: 'required', header: 'Required fields', width: 48 },
    { key: 'notes', header: 'Notes', width: 70 },
  ]
  guide.getRow(1).font = { bold: true }
  guide.addRows([
    { sheet: 'Transactions', required: 'Date, Type, Amount', notes: 'Type: cash_in, expense, or adjustment. Leave ID blank for new rows.' },
    { sheet: 'People', required: 'Name', notes: 'Person names are used to connect handouts and person expenses.' },
    { sheet: 'Handouts', required: 'Date, Person, Amount', notes: 'Person must match the People sheet.' },
    { sheet: 'PersonExpenses', required: 'Date, Person, Amount', notes: 'Separate multiple subcategories with semicolons.' },
    { sheet: 'Receipts', required: 'Date, Total', notes: 'Items format: Item name @ 10.00; Another item @ 20.00.' },
  ])
  await downloadWorkbook(workbook, 'steward-financing-import-template.xlsx')
}

async function downloadWorkbook(workbook, filename) {
  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function inspectWorkbook(file) {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  return workbook.worksheets.map((sheet) => {
    const headers = []
    sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, column) => {
      headers[column - 1] = cellText(cell).trim() || `Column ${column}`
    })
    const rows = []
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return
      const record = {}
      headers.forEach((header, index) => { record[header] = cellText(row.getCell(index + 1)).trim() })
      if (Object.values(record).some(Boolean)) rows.push(record)
    })
    return { name: sheet.name, headers, rows }
  })
}

export const IMPORT_TARGETS = {
  transactions: ['id', 'date', 'type', 'amount', 'category', 'subcategories_text', 'subcategory_breakdown_text', 'description'],
  people: ['id', 'name', 'position', 'created_at', 'note'],
  handouts: ['id', 'date', 'person_name', 'amount', 'note'],
  personExpenses: ['id', 'date', 'person_name', 'amount', 'category', 'subcategories_text', 'subcategory_breakdown_text', 'description'],
  receipts: ['id', 'receipt_date', 'vendor', 'total', 'category', 'subcategories_text', 'subcategory_breakdown_text', 'items_text'],
}

export function mapSheetRows(sheet, target, mapping) {
  const records = sheet.rows.map((row) => Object.fromEntries(
    IMPORT_TARGETS[target].map((field) => [field, mapping[field] ? row[mapping[field]] || '' : '']),
  ))
  return normalizeRows(target, records)
}

function cellText(cell) {
  const v = cell?.value
  if (v == null) return ''
  if (v instanceof Date) {
    const pad = (x) => String(x).padStart(2, '0')
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'object') return String(v.text ?? v.result ?? '')
  return String(v)
}

function sheetToRows(sheet, layout) {
  if (!sheet) return []
  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return // header
    const record = {}
    layout.forEach(([key], i) => {
      record[key] = cellText(row.getCell(i + 1)).trim()
    })
    if (Object.values(record).some((v) => v !== '')) rows.push(record)
  })
  return rows
}

const num = (value) => {
  const parsed = Number(String(value).replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

const list = (value) => String(value || '').split(/[;,]/).map((item) => item.trim()).filter(Boolean)
const breakdownText = (entries = []) => entries.map((entry) => `${entry.name} @ ${entry.amount}`).join('; ')
const breakdown = (value) => String(value || '').split(';').map((item) => item.trim()).filter(Boolean).map((item) => {
  const match = item.match(/^(.*)@\s*([\d.,-]+)$/)
  return match ? { name: match[1].trim(), amount: num(match[2]) } : null
}).filter((item) => item?.name && item.amount > 0)

function normalizeRows(target, rows) {
  if (target === 'transactions') return rows.map((row) => ({
    id: row.id || null,
    date: row.date || todayISO(),
    type: ['cash_in', 'expense', 'adjustment'].includes(row.type) ? row.type : 'expense',
    amount: num(row.amount),
    category: row.category || null,
    subcategories: list(row.subcategories_text),
    subcategory_breakdown: breakdown(row.subcategory_breakdown_text),
    description: row.description || null,
  })).filter((row) => row.amount !== 0)
  if (target === 'people') return rows.map((row) => ({
    id: row.id || null, name: row.name, position: row.position || 'Member', created_at: row.created_at || undefined, note: row.note || null,
  })).filter((row) => row.name)
  if (target === 'handouts') return rows.map((row) => ({
    id: row.id || null, date: row.date || todayISO(), person_name: row.person_name,
    amount: num(row.amount), note: row.note || null,
  })).filter((row) => row.person_name && row.amount > 0)
  if (target === 'personExpenses') return rows.map((row) => ({
    id: row.id || null, date: row.date || todayISO(), person_name: row.person_name,
    amount: num(row.amount), category: row.category || null,
    subcategories: list(row.subcategories_text), description: row.description || null,
    subcategory_breakdown: breakdown(row.subcategory_breakdown_text),
  })).filter((row) => row.person_name && row.amount > 0)
  if (target === 'receipts') return rows.map((row) => ({
    id: row.id || null, receipt_date: row.receipt_date || todayISO(),
    vendor: row.vendor || null, total: num(row.total), category: row.category || null,
    subcategories: list(row.subcategories_text),
    subcategory_breakdown: breakdown(row.subcategory_breakdown_text),
    items: (row.items_text || '').split(';').map((item) => item.trim()).filter(Boolean).map((item) => {
      const match = item.match(/^(.*)@\s*([\d.,-]+)$/)
      return match ? { name: match[1].trim(), price: num(match[2]) } : { name: item, price: 0 }
    }),
  })).filter((row) => row.total >= 0)
  return []
}

/**
 * Parse an uploaded .xlsx file (same layout as the export) into plain records.
 * Returns { transactions, people, handouts, personExpenses, receipts }.
 */
export async function parseWorkbook(file) {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const get = (name) => sheetToRows(workbook.getWorksheet(name), SHEETS[name])

  return {
    transactions: normalizeRows('transactions', get('Transactions')),
    people: normalizeRows('people', get('People')),
    handouts: normalizeRows('handouts', get('Handouts')),
    personExpenses: normalizeRows('personExpenses', get('PersonExpenses')),
    receipts: normalizeRows('receipts', get('Receipts')),
  }
}
