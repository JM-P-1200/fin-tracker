import crypto from 'node:crypto'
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
const base64url = (value) => Buffer.from(value).toString('base64url')

async function googleAccessToken() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n')
  if (!email || !privateKey) throw new Error('Google service-account environment variables are not configured.')
  const now = Math.floor(Date.now() / 1000)
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64url(JSON.stringify({ iss: email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), privateKey).toString('base64url')
  const result = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${signature}` }) })
  const body = await result.json()
  if (!result.ok) throw new Error(body.error_description || 'Google authentication failed.')
  return body.access_token
}

async function googleRequest(token, url, options = {}) {
  const result = await fetch(url, { ...options, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(options.headers || {}) } })
  const body = await result.json().catch(() => ({}))
  if (!result.ok) throw new Error(body.error?.message || 'Google Sheets request failed.')
  return body
}

const encodeCell = (value) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : value
function decodeCell(column, value) {
  if (value === '' || value == null) return null
  if (jsonColumns.has(column)) { try { return JSON.parse(value) } catch { return column === 'subcategories' ? String(value).split(';').map((item) => item.trim()).filter(Boolean) : [] } }
  if (booleanColumns.has(column)) return value === true || String(value).toLowerCase() === 'true'
  if (numberColumns.has(column)) return Number(value) || 0
  return value
}

async function ensureSheets(token, spreadsheetId) {
  const metadata = await googleRequest(token, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`)
  const existing = new Set((metadata.sheets || []).map((sheet) => sheet.properties.title))
  const requests = DEFINITIONS.filter(([title]) => !existing.has(title)).map(([title]) => ({ addSheet: { properties: { title } } }))
  if (requests.length) await googleRequest(token, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) })
}

async function pushToSheet(supabase, token, spreadsheetId, userId) {
  await ensureSheets(token, spreadsheetId)
  const data = []
  for (const [title, table, columns] of DEFINITIONS) {
    const { data: rows, error } = await supabase.from(table).select(columns.join(',')).eq('user_id', userId)
    if (error) throw error
    data.push({ range: `${title}!A1`, values: [columns, ...(rows || []).map((row) => columns.map((column) => encodeCell(row[column])))] })
  }
  await googleRequest(token, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`, { method: 'POST', body: JSON.stringify({ ranges: DEFINITIONS.map(([title]) => `${title}!A:Z`) }) })
  return googleRequest(token, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) })
}

async function pullFromSheet(supabase, token, spreadsheetId, userId) {
  const ranges = DEFINITIONS.map(([title]) => `ranges=${encodeURIComponent(`${title}!A:Z`)}`).join('&')
  const result = await googleRequest(token, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges}`)
  let importedRows = 0
  for (let index = 0; index < DEFINITIONS.length; index += 1) {
    const [, table, allowedColumns] = DEFINITIONS[index]
    const values = result.valueRanges?.[index]?.values || []
    if (values.length < 2) continue
    const headers = values[0]
    const rows = values.slice(1).map((cells) => Object.fromEntries(headers.map((column, cellIndex) => [column, decodeCell(column, cells[cellIndex])]))).map((row) => {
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
    const googleToken = await googleAccessToken()
    const syncResult = request.body.direction === 'pull' ? await pullFromSheet(supabase, googleToken, spreadsheetId, user.id) : await pushToSheet(supabase, googleToken, spreadsheetId, user.id)
    await supabase.from('user_settings').upsert({ user_id: user.id, google_sheet_id: spreadsheetId, google_sheet_last_sync_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    return response.status(200).json({ ok: true, serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, ...syncResult })
  } catch (error) {
    return response.status(500).json({ error: error.message || 'Google Sheets sync failed.' })
  }
}
