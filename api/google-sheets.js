import { createClient } from '@supabase/supabase-js'

const DEFINITIONS = [
  ['Categories', 'finance_categories', ['id', 'name', 'active', 'sort_order', 'created_at']],
  ['Subcategories', 'finance_subcategories', ['id', 'category_id', 'name', 'active', 'sort_order', 'created_at']],
  ['People', 'people', ['id', 'name', 'position', 'note', 'account_email', 'access_enabled', 'archived_at', 'created_at']],
  ['Projects', 'finance_projects', ['id', 'name', 'description', 'budget', 'status', 'start_date', 'end_date', 'created_at', 'updated_at']],
  ['Receipts', 'receipts', ['id', 'receipt_date', 'person_id', 'vendor', 'total', 'category', 'subcategories', 'subcategory_breakdown', 'project_id', 'image_path', 'created_at']],
  ['Transactions', 'transactions', ['id', 'date', 'type', 'amount', 'category', 'subcategories', 'subcategory_breakdown', 'description', 'project_id', 'receipt_id', 'created_at']],
  ['Handouts', 'handouts', ['id', 'date', 'person_id', 'amount', 'note', 'project_id', 'created_at']],
  ['PersonExpenses', 'person_expenses', ['id', 'date', 'person_id', 'amount', 'category', 'subcategories', 'subcategory_breakdown', 'description', 'project_id', 'receipt_id', 'created_at']],
  ['ProjectAllocations', 'project_allocations', ['id', 'project_id', 'person_id', 'amount', 'note', 'created_at', 'updated_at']],
]
const jsonColumns = new Set(['subcategories', 'subcategory_breakdown'])
const booleanColumns = new Set(['access_enabled', 'active'])
const numberColumns = new Set(['amount', 'total', 'budget', 'sort_order'])
const encodeCell = (value) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : value

function decodeCell(column, value) {
  if (value === '' || value == null) return null
  if (jsonColumns.has(column)) { try { return JSON.parse(value) } catch { return column === 'subcategories' ? String(value).split(';').map((item) => item.trim()).filter(Boolean) : [] } }
  if (booleanColumns.has(column)) return value === true || String(value).toLowerCase() === 'true'
  if (numberColumns.has(column)) return Number(value) || 0
  return value
}

async function appsScriptRequest(payload) {
  const url = process.env.GOOGLE_APPS_SCRIPT_URL
  const secret = process.env.GOOGLE_APPS_SCRIPT_SECRET
  if (!url || !secret) throw new Error('Google Apps Script URL and secret are not configured in Vercel.')
  const result = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...payload, secret }), redirect: 'follow' })
  const body = await result.json().catch(() => ({}))
  if (!result.ok || !body.ok) throw new Error(body.error || 'Google Apps Script sync failed.')
  return body
}

async function pushToSheet(supabase, spreadsheetId, userId) {
  const datasets = []
  for (const [title, table, columns] of DEFINITIONS) {
    const { data: rows, error } = await supabase.from(table).select(columns.join(',')).eq('user_id', userId)
    if (error) throw error
    datasets.push({ title, columns, rows: (rows || []).map((row) => columns.map((column) => encodeCell(row[column]))) })
  }
  return appsScriptRequest({ action: 'write', spreadsheetId, datasets })
}

async function pullFromSheet(supabase, spreadsheetId, userId) {
  const result = await appsScriptRequest({ action: 'read', spreadsheetId, sheets: DEFINITIONS.map(([title]) => ({ title })) })
  let importedRows = 0
  for (const [title, table, allowedColumns] of DEFINITIONS) {
    const values = result.datasets?.find((dataset) => dataset.title === title)?.values || []
    if (values.length < 2) continue
    const headers = values[0]
    const rows = values.slice(1).map((cells) => Object.fromEntries(headers.map((column, index) => [column, decodeCell(column, cells[index])]))).map((row) => {
      const clean = { user_id: userId }
      for (const column of allowedColumns) if (row[column] != null && row[column] !== '') clean[column] = row[column]
      if (!clean.id) delete clean.id
      return clean
    }).filter((row) => Object.keys(row).length > 1)
    if (!rows.length) continue
    const withId = rows.filter((row) => row.id)
    const withoutId = rows.filter((row) => !row.id)
    if (withId.length) { const { error } = await supabase.from(table).upsert(withId); if (error) throw error }
    if (withoutId.length) { const { error } = await supabase.from(table).insert(withoutId); if (error) throw error }
    importedRows += rows.length
  }
  return { importedRows }
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'Method not allowed' })
  try {
    const accessToken = String(request.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (!accessToken) return response.status(401).json({ error: 'Missing session token.' })
    const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, { global: { headers: { Authorization: `Bearer ${accessToken}` } }, auth: { persistSession: false } })
    const { data: { user }, error: userError } = await supabase.auth.getUser(accessToken)
    if (userError || !user) return response.status(401).json({ error: 'Invalid session.' })
    const spreadsheetId = String(request.body?.spreadsheetId || '').trim()
    if (!spreadsheetId) return response.status(400).json({ error: 'Spreadsheet ID is required.' })
    const syncResult = request.body.direction === 'pull' ? await pullFromSheet(supabase, spreadsheetId, user.id) : await pushToSheet(supabase, spreadsheetId, user.id)
    await supabase.from('user_settings').upsert({ user_id: user.id, google_sheet_id: spreadsheetId, google_sheet_last_sync_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    return response.status(200).json({ ok: true, ...syncResult })
  } catch (error) {
    return response.status(500).json({ error: error.message || 'Google Sheets sync failed.' })
  }
}
