import { todayISO } from './format'

// ExcelJS is ~1 MB minified — load it only when import/export is used.
const loadExcelJS = () => import('exceljs').then((m) => m.default ?? m)

// Sheet layouts. Column keys map 1:1 to database fields so a round trip
// (export -> edit -> import) preserves data.
const SHEETS = {
  Transactions: [
    ['id', 'ID', 38],
    ['date', 'Date', 12],
    ['type', 'Type (cash_in | expense | adjustment)', 30],
    ['amount', 'Amount', 12],
    ['category', 'Category', 18],
    ['description', 'Description', 40],
  ],
  People: [
    ['id', 'ID', 38],
    ['name', 'Name', 24],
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
    ['description', 'Description', 40],
  ],
  Receipts: [
    ['id', 'ID', 38],
    ['receipt_date', 'Date', 12],
    ['vendor', 'Vendor', 26],
    ['total', 'Total', 12],
    ['category', 'Category', 18],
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
    category: t.category || '', description: t.description || '',
  })))
  addSheet(workbook, 'People', people.map((p) => ({
    id: p.id, name: p.name, note: p.note || '',
  })))
  addSheet(workbook, 'Handouts', handouts.map((h) => ({
    id: h.id, date: h.date, person_name: personName(h.person_id),
    amount: Number(h.amount), note: h.note || '',
  })))
  addSheet(workbook, 'PersonExpenses', personExpenses.map((e) => ({
    id: e.id, date: e.date, person_name: personName(e.person_id),
    amount: Number(e.amount), category: e.category || '', description: e.description || '',
  })))
  addSheet(workbook, 'Receipts', receipts.map((r) => ({
    id: r.id, receipt_date: r.receipt_date, vendor: r.vendor || '',
    total: Number(r.total), category: r.category || '',
    items_text: (r.items || []).map((i) => `${i.name} @ ${i.price}`).join('; '),
  })))

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `fin-tracker-${todayISO()}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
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

/**
 * Parse an uploaded .xlsx file (same layout as the export) into plain records.
 * Returns { transactions, people, handouts, personExpenses, receipts }.
 */
export async function parseWorkbook(file) {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const get = (name) => sheetToRows(workbook.getWorksheet(name), SHEETS[name])

  const num = (v) => {
    const n = Number(String(v).replace(/[^\d.-]/g, ''))
    return Number.isFinite(n) ? n : 0
  }

  return {
    transactions: get('Transactions').map((r) => ({
      id: r.id || null,
      date: r.date || todayISO(),
      type: ['cash_in', 'expense', 'adjustment'].includes(r.type) ? r.type : 'expense',
      amount: num(r.amount),
      category: r.category || null,
      description: r.description || null,
    })),
    people: get('People').map((r) => ({
      id: r.id || null, name: r.name, note: r.note || null,
    })).filter((r) => r.name),
    handouts: get('Handouts').map((r) => ({
      id: r.id || null, date: r.date || todayISO(),
      person_name: r.person_name, amount: num(r.amount), note: r.note || null,
    })).filter((r) => r.person_name && r.amount > 0),
    personExpenses: get('PersonExpenses').map((r) => ({
      id: r.id || null, date: r.date || todayISO(),
      person_name: r.person_name, amount: num(r.amount),
      category: r.category || null, description: r.description || null,
    })).filter((r) => r.person_name && r.amount > 0),
    receipts: get('Receipts').map((r) => ({
      id: r.id || null, receipt_date: r.receipt_date || todayISO(),
      vendor: r.vendor || null, total: num(r.total), category: r.category || null,
      items: (r.items_text || '')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const m = s.match(/^(.*)@\s*([\d.,-]+)$/)
          return m ? { name: m[1].trim(), price: num(m[2]) } : { name: s, price: 0 }
        }),
    })),
  }
}
