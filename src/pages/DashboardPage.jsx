import { Link } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { PageHeader, Card, ErrorNote } from '../components/ui'
import { StatTile, CategoryBars } from '../components/charts'
import { formatMoney } from '../lib/format'

export default function DashboardPage() {
  const { totals, transactions, personExpenses, loading, error, preferences } = useData()

  // Expenses by category — personal expense transactions + person expenses combined.
  const byCategory = {}
  for (const t of transactions.filter((t) => t.type === 'expense')) {
    const key = t.category || 'Uncategorized'
    byCategory[key] = (byCategory[key] || 0) + Number(t.amount)
  }
  for (const e of personExpenses) {
    const key = e.category || 'Uncategorized'
    byCategory[key] = (byCategory[key] || 0) + Number(e.amount)
  }
  const categoryData = Object.entries(byCategory).map(([label, value]) => ({ label, value }))

  const bySubcategory = {}
  for (const expense of [...transactions.filter((t) => t.type === 'expense'), ...personExpenses]) {
    const splits = Array.isArray(expense.subcategory_breakdown) ? expense.subcategory_breakdown : []
    let allocated = 0
    for (const split of splits) {
      const amount = Number(split.amount) || 0
      if (!split.name || amount <= 0) continue
      bySubcategory[split.name] = (bySubcategory[split.name] || 0) + amount
      allocated += amount
    }
    const remainder = Math.max(0, Number(expense.amount) - allocated)
    if (remainder > 0) {
      const key = splits.length ? `${expense.category || 'Uncategorized'} · Unallocated` : expense.category || 'Uncategorized'
      bySubcategory[key] = (bySubcategory[key] || 0) + remainder
    }
  }
  const subcategoryData = Object.entries(bySubcategory).map(([label, value]) => ({ label, value }))

  const tallyRows = [
    { label: 'Money on hand (yours)', value: totals.moneyOnHand },
    { label: 'Your personal expenses', value: totals.personalExpenses },
    { label: "Spent by people you've given money to", value: totals.totalPersonExpenses },
    { label: 'Still held by those people', value: totals.totalPersonBalances },
  ]

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={loading ? 'Refreshing…' : 'Where your money is right now.'}
      />
      <ErrorNote>{error}</ErrorNote>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Money on hand"
          value={totals.moneyOnHand}
          hidden={preferences.hideMoneyOnHand}
          negative={totals.moneyOnHand < 0}
          support="Cash in − expenses − handouts ± adjustments"
        />
        <StatTile
          label="Total handed out"
          value={totals.totalHandedOut}
          support={`${formatMoney(totals.totalPersonBalances)} still unspent by them`}
        />
        <StatTile
          label="Total expenses"
          value={totals.totalExpenses}
          support="Yours + everyone you funded"
        />
        <StatTile label="Total cash in" value={totals.cashIn} support="All money received" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-[var(--viz-ink)]">
            Expenses by category
          </h2>
          <CategoryBars data={categoryData} title="Expenses by category" />
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-[var(--viz-ink)]">Expenses by subcategory</h2>
          <CategoryBars data={subcategoryData} title="Expenses by subcategory" />
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold">Tally — where the money went</h2>
          <table className="w-full text-sm">
            <tbody>
              {tallyRows.map((row) => (
                <tr key={row.label} className="border-b border-stone-100 last:border-0">
                  <td className="py-2 text-stone-600">{row.label}</td>
                  <td className="py-2 text-right font-medium tabular-nums">
                    {row.label.startsWith('Money on hand') && preferences.hideMoneyOnHand ? '••••••' : formatMoney(row.value)}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-stone-300">
                <td className="py-2 font-semibold">Total accounted for</td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {formatMoney(totals.accountedFor)}
                </td>
              </tr>
              <tr>
                <td className="py-2 text-stone-600">Total cash in ± adjustments</td>
                <td className="py-2 text-right font-medium tabular-nums">
                  {formatMoney(totals.cashIn + totals.adjustments)}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">
            The two bottom lines always match — every peso of cash in is either still on hand,
            spent by you, spent by someone you funded, or still in their pocket.
          </p>
        </Card>
      </div>

      <div className="mt-6">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">People — given vs. spent</h2>
            <Link to="/people" className="text-sm text-stone-600 underline-offset-2 hover:underline">
              Manage people →
            </Link>
          </div>
          {totals.perPerson.length === 0 ? (
            <p className="py-4 text-center text-sm text-stone-500">
              No people yet. Add someone on the People page when you hand them money.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
                    <th className="py-2 pr-4 font-medium">Person</th>
                    <th className="py-2 pr-4 text-right font-medium">Given</th>
                    <th className="py-2 pr-4 text-right font-medium">Spent</th>
                    <th className="py-2 text-right font-medium">Balance on hand</th>
                  </tr>
                </thead>
                <tbody>
                  {totals.perPerson.map((p) => (
                    <tr key={p.id} className="border-b border-stone-100 last:border-0">
                      <td className="py-2 pr-4">
                        <Link to={`/people/${p.id}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{formatMoney(p.given)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{formatMoney(p.spent)}</td>
                      <td
                        className={`py-2 text-right font-medium tabular-nums ${
                          p.balance < 0 ? 'text-red-700' : ''
                        }`}
                      >
                        {formatMoney(p.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
