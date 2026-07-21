import { useState } from 'react'
import { formatMoney } from '../lib/format'

// Stat tile: headline number, label above, optional support line below.
export function StatTile({ label, value, support, negative = false, hidden = false }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-[var(--viz-surface)] p-4">
      <div className="text-[11px] font-medium tracking-wide text-[var(--viz-ink-muted)] uppercase">
        {label}
      </div>
      <div
        className={`mt-1 text-2xl font-semibold ${
          negative ? 'text-[var(--viz-critical)]' : 'text-[var(--viz-ink)]'
        }`}
      >
        {hidden ? '••••••' : formatMoney(value)}
      </div>
      {support && <div className="mt-1 text-xs text-[var(--viz-ink-secondary)]">{support}</div>}
    </div>
  )
}

/**
 * Horizontal bar chart for magnitude across categories.
 * Single series (one hue), direct value labels, per-bar hover highlight.
 * data: [{ label, value }] — rendered sorted descending.
 */
export function CategoryBars({ data, title }) {
  const [hover, setHover] = useState(null)
  const rows = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value)
  const max = Math.max(...rows.map((d) => d.value), 1)

  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-[var(--viz-ink-muted)]">
        No expenses recorded yet.
      </p>
    )
  }

  return (
    <div role="img" aria-label={title}>
      <div className="space-y-2">
        {rows.map((d, i) => (
          <div
            key={d.label}
            className="grid grid-cols-[minmax(90px,30%)_1fr_auto] items-center gap-2 rounded px-1 py-0.5"
            style={{ background: hover === i ? 'var(--viz-grid)' : 'transparent' }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="truncate text-xs text-[var(--viz-ink-secondary)]">{d.label}</div>
            <div className="relative h-4 border-l-2 border-[var(--viz-baseline)]">
              <div
                className="absolute inset-y-0.5 left-0 rounded-r-[4px] bg-[var(--viz-series-1)]"
                style={{ width: `${(d.value / max) * 100}%`, minWidth: '2px' }}
              />
            </div>
            <div className="text-right text-xs font-medium tabular-nums text-[var(--viz-ink)]">
              {formatMoney(d.value)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
