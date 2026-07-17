export const CURRENCY = import.meta.env.VITE_CURRENCY_SYMBOL || '₱'

export function formatMoney(value) {
  const n = Number(value) || 0
  const sign = n < 0 ? '-' : ''
  return `${sign}${CURRENCY}${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDate(value) {
  if (!value) return '—'
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function todayISO() {
  const d = new Date()
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const DEFAULT_CATEGORIES = [
  'Food & Groceries',
  'Transportation',
  'Utilities',
  'Household',
  'Health',
  'Education',
  'Business',
  'Personal',
  'Other',
]
