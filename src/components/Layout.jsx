import { NavLink } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { formatMoney } from '../lib/format'

const NAV = [
  { to: '/', label: 'Dashboard', icon: '📊', end: true },
  { to: '/receipts', label: 'Receipts', icon: '🧾' },
  { to: '/people', label: 'People', icon: '👥' },
  { to: '/transactions', label: 'Cash In / Out', icon: '💵' },
  { to: '/import-export', label: 'Import / Export', icon: '📁' },
  { to: '/coming-soon', label: 'Coming Soon', icon: '🔮' },
]

export default function Layout({ children }) {
  const { session } = useAuth()
  const { totals, isManagedUser, managedPerson } = useData()
  const visibleNav = isManagedUser
    ? [{ to: `/people/${managedPerson.id}`, label: 'My balance', icon: '💼', end: true }]
    : NAV
  const displayedBalance = isManagedUser
    ? totals.perPerson.find((person) => person.id === managedPerson.id)?.balance || 0
    : totals.moneyOnHand

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-stone-200 bg-white lg:min-h-screen lg:w-64 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2 p-4 lg:block">
          <div>
            <div className="text-lg font-bold tracking-tight">Fin Tracker</div>
            <div className="truncate text-xs text-stone-500">{session?.user?.email}</div>
          </div>
          <div className="rounded-lg bg-stone-100 px-3 py-2 text-right lg:mt-4 lg:text-left">
            <div className="text-[11px] font-medium tracking-wide text-stone-500 uppercase">
              {isManagedUser ? 'My money on hand' : 'Money on hand'}
            </div>
            <div className={`text-lg font-semibold ${displayedBalance < 0 ? 'text-red-700' : ''}`}>
              {formatMoney(displayedBalance)}
            </div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:pb-4">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                  isActive ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`
              }
            >
              <span aria-hidden>{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
          <button
            onClick={() => supabase.auth.signOut()}
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-500 hover:bg-stone-100 lg:mt-auto"
          >
            <span aria-hidden>🚪</span> Sign out
          </button>
        </nav>
      </aside>
      <main className="flex-1 p-4 lg:p-8">{children}</main>
    </div>
  )
}
