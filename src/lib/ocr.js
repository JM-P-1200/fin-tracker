let workerPromise = null

export async function optimizeReceiptImage(file, maxDimension = 1800) {
  if (!file?.type?.startsWith('image/') || file.type === 'image/svg+xml') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size < 1_500_000) { bitmap.close(); return file }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    return blob ? new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}

// Tesseract (~2 MB with its wasm) loads only when the user first scans.
function getWorker() {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) => createWorker('eng'))
  }
  return workerPromise
}

/**
 * Run OCR on a receipt image and return { text, parsed }.
 * parsed = { vendor, date (YYYY-MM-DD | null), total (number | null), items: [{name, price}] }
 */
export async function scanReceipt(imageFile) {
  const worker = await getWorker()
  const { data } = await worker.recognize(imageFile)
  const text = data.text || ''
  return { text, parsed: parseReceiptText(text) }
}

const MONEY = /(?:[₱$€£]|PHP|USD)?\s*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\b/

function toNumber(raw) {
  if (!raw) return null
  let s = raw.replace(/[^\d.,]/g, '')
  // Decide decimal separator: the last , or . followed by exactly 2 digits.
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  const sep = Math.max(lastComma, lastDot)
  if (sep >= 0 && s.length - sep - 1 === 2) {
    s = s.slice(0, sep).replace(/[.,]/g, '') + '.' + s.slice(sep + 1)
  } else {
    s = s.replace(/[.,]/g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
}

function parseDate(text) {
  const pad = (x) => String(x).padStart(2, '0')
  const valid = (y, m, d) =>
    y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31
      ? `${y}-${pad(m)}-${pad(d)}`
      : null

  // 2024-07-15 / 2024/07/15
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (m) {
    const r = valid(+m[1], +m[2], +m[3])
    if (r) return r
  }
  // 07/15/2024 or 15/07/2024 (assume MM/DD first, swap if invalid)
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/)
  if (m) {
    let y = +m[3]
    if (y < 100) y += 2000
    return valid(y, +m[1], +m[2]) || valid(y, +m[2], +m[1])
  }
  // Jul 15, 2024 / 15 Jul 2024
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d{2})\b/)
  if (m) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()]
    if (mo) {
      const r = valid(+m[3], mo, +m[2])
      if (r) return r
    }
  }
  m = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/)
  if (m) {
    const mo = MONTHS[m[2].slice(0, 3).toLowerCase()]
    if (mo) {
      const r = valid(+m[3], mo, +m[1])
      if (r) return r
    }
  }
  return null
}

const TOTAL_LINE = /\b(grand\s*total|amount\s*due|total\s*due|total\s*amount|total)\b/i
const SKIP_LINE = /\b(sub\s*total|subtotal|cash|change|tender|vat|tax|discount|balance|payment|card|credit|debit|ref|invoice|receipt|tel|phone|thank)\b/i

export function parseReceiptText(text) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  // Vendor: first line with real letters that isn't a date/number line.
  let vendor = null
  for (const line of lines.slice(0, 5)) {
    const letters = line.replace(/[^A-Za-z]/g, '')
    if (letters.length >= 3 && !TOTAL_LINE.test(line)) {
      vendor = line.replace(/\s{2,}/g, ' ').slice(0, 60)
      break
    }
  }

  // Total: prefer explicit "total" lines (last one wins — grand total is
  // usually below subtotal); fall back to the largest money value seen.
  let total = null
  let largest = null
  for (const line of lines) {
    const m = line.match(MONEY)
    if (!m) continue
    const value = toNumber(m[1])
    if (value == null) continue
    if (largest == null || value > largest) largest = value
    if (TOTAL_LINE.test(line) && !/sub\s*total|subtotal/i.test(line)) total = value
  }
  if (total == null) total = largest

  // Items: lines that end with a price and aren't totals/metadata.
  const items = []
  for (const line of lines) {
    if (TOTAL_LINE.test(line) || SKIP_LINE.test(line)) continue
    const m = line.match(new RegExp(`${MONEY.source}\\s*$`))
    if (!m) continue
    const price = toNumber(m[1])
    const name = line.slice(0, m.index).replace(/[\s.\-_]+$/, '').trim()
    if (price != null && name.replace(/[^A-Za-z]/g, '').length >= 2) {
      items.push({ name: name.slice(0, 60), price })
    }
  }

  return { vendor, date: parseDate(text), total, items: items.slice(0, 30) }
}
