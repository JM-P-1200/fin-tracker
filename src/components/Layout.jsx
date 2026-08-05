import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { formatMoney } from '../lib/format'
import { Icon } from './icons'

const DESKTOP_NAV = [
  { to: '/', label: 'Dashboard', icon: 'home', end: true },
  { to: '/receipts', label: 'Receipts', icon: 'receipt' },
  { to: '/people', label: 'People', icon: 'people' },
  { to: '/transactions', label: 'Cash In / Out', icon: 'money' },
  { to: '/projects', label: 'Projects', icon: 'file' },
  { to: '/import-export', label: 'Import / Export', icon: 'file' },
  { to: '/coming-soon', label: 'Coming Soon', icon: 'spark' },
  { to: '/finance-settings', label: 'Finance settings', icon: 'settings' },
]

const MOBILE_NAV = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/people', label: 'People', icon: 'people' },
  { to: '/receipts', label: 'Receipts', icon: 'receipt' },
  { to: '/finance-settings', label: 'Settings', icon: 'settings' },
]

export default function Layout({ children }) {
  const navigate = useNavigate()
  const { session } = useAuth()
  const { totals, isManagedUser, isDelegatedAdmin, managedPerson, access, preferences } = useData()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('fin-sidebar-collapsed') === 'true')
  const [quickMenu, setQuickMenu] = useState(false)
  const managedHome = managedPerson ? `/people/${managedPerson.id}` : '/finance-settings'
  const desktopNav = isManagedUser
    ? [
        { to: managedHome, label: 'My balance', icon: 'money', end: true },
        ...(isDelegatedAdmin && access.enabled ? [{ to: '/people', label: 'My people', icon: 'people' }] : []),
        ...(access.enabled && access.scanReceipts ? [{ to: '/receipts', label: 'Receipts', icon: 'receipt' }] : []),
        { to: '/finance-settings', label: 'Finance settings', icon: 'settings' },
      ]
    : DESKTOP_NAV
  const mobileNav = isManagedUser
    ? [
        { to: managedHome, label: 'Balance', icon: 'money', end: true },
        ...(isDelegatedAdmin && access.enabled ? [{ to: '/people', label: 'People', icon: 'people' }] : []),
        { to: '/finance-settings', label: 'Settings', icon: 'settings' },
      ]
    : MOBILE_NAV
  const displayedBalance = isManagedUser
    ? totals.perPerson.find((person) => person.id === managedPerson?.id)?.balance || 0
    : totals.moneyOnHand
  const canQuickAdd = !isManagedUser || (access.enabled && (access.addExpenses || access.scanReceipts))
  const hideBalance = preferences.hideMoneyOnHand || (isManagedUser && !access.viewBalance)
  const managedSettingsNav = isManagedUser ? mobileNav[mobileNav.length - 1] : null
  const managedPrimaryNav = isManagedUser ? mobileNav.slice(0, -1) : []

  function toggleSidebar() {
    setCollapsed((current) => {
      localStorage.setItem('fin-sidebar-collapsed', String(!current))
      return !current
    })
  }

  function quickAdd() {
    setQuickMenu(true)
  }

  function chooseQuickAction(path) {
    setQuickMenu(false)
    navigate(path)
  }

  return (
    <div className="min-h-screen bg-stone-100 lg:flex">
      <aside className={`hidden min-h-screen shrink-0 border-r border-stone-200 bg-white transition-[width] duration-200 lg:flex lg:flex-col ${collapsed ? 'w-[84px]' : 'w-64'}`}>
        <div className="flex h-20 items-center gap-3 border-b border-stone-100 px-4">
          <img src="/favicon.svg" alt="" className="h-11 w-11 shrink-0" />
          {!collapsed && <div className="min-w-0"><div className="font-black tracking-tight">Steward Financing</div><div className="truncate text-xs text-stone-500">{session?.user?.email}</div></div>}
        </div>
        <div className={`m-3 rounded-2xl bg-blue-50 ${collapsed ? 'px-2 py-3 text-center' : 'p-4'}`}>
          {!collapsed && <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600">{isManagedUser ? 'My balance' : 'Money on hand'}</div>}
          <div className={`font-black tabular-nums text-blue-950 ${collapsed ? 'text-xs' : 'mt-1 text-xl'} ${displayedBalance < 0 ? 'text-red-700' : ''}`}>
            {hideBalance ? '••••••' : formatMoney(displayedBalance)}
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
          {desktopNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} title={collapsed ? item.label : undefined} className={({ isActive }) => `flex h-11 items-center rounded-xl text-sm font-semibold transition ${collapsed ? 'justify-center px-2' : 'gap-3 px-3'} ${isActive ? 'bg-blue-600 text-white shadow-sm' : 'text-stone-600 hover:bg-blue-50 hover:text-blue-700'}`}>
              <Icon name={item.icon} className="h-5 w-5 shrink-0" />{!collapsed && item.label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-1 border-t border-stone-100 p-3">
          <button onClick={toggleSidebar} className={`flex h-10 w-full items-center rounded-xl text-sm font-semibold text-stone-500 hover:bg-stone-100 ${collapsed ? 'justify-center' : 'gap-3 px-3'}`} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Icon name="chevron" className={`h-5 w-5 transition-transform ${collapsed ? '' : 'rotate-180'}`} />{!collapsed && 'Collapse sidebar'}
          </button>
          <button onClick={() => supabase.auth.signOut()} className={`flex h-10 w-full items-center rounded-xl text-sm font-semibold text-stone-500 hover:bg-red-50 hover:text-red-700 ${collapsed ? 'justify-center' : 'gap-3 px-3'}`} title={collapsed ? 'Sign out' : undefined}>
            <Icon name="logout" className="h-5 w-5" />{!collapsed && 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-stone-200 bg-white/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2"><img src="/favicon.svg" alt="" className="h-9 w-9" /><div><div className="text-sm font-black">Steward Financing</div><div className="text-[10px] text-stone-500">{isDelegatedAdmin ? 'Finance superadmin' : isManagedUser ? managedPerson?.position || 'Personal account' : 'Finance superadmin'}</div></div></div>
          <div className="text-right"><div className="text-[9px] font-bold uppercase tracking-wider text-stone-400">{isManagedUser ? 'My balance' : 'On hand'}</div><div className="text-sm font-black text-blue-900">{hideBalance ? '••••••' : formatMoney(displayedBalance)}</div></div>
        </header>
        <main className="p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-8">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 px-3 pb-[max(.6rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_rgba(15,23,42,.08)] backdrop-blur lg:hidden">
        <div className={`mx-auto grid max-w-lg items-end ${isManagedUser ? '' : 'grid-cols-5'}`} style={isManagedUser ? { gridTemplateColumns: `repeat(${managedPrimaryNav.length + 2}, minmax(0, 1fr))` } : undefined}>
          {isManagedUser ? (
            <>
              {managedPrimaryNav.map((item) => <MobileLink key={item.to} item={item} />)}
              <button onClick={quickAdd} disabled={!canQuickAdd} className="group -mt-8 flex flex-col items-center gap-1 disabled:opacity-40"><span className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-blue-600 text-white shadow-lg shadow-blue-200 transition group-active:scale-95"><Icon name="plus" className="h-8 w-8" /></span><span className="text-[10px] font-bold text-blue-700">Add</span></button>
              <MobileLink item={managedSettingsNav} />
            </>
          ) : (
            <>
              <MobileLink item={mobileNav[0]} />
              <MobileLink item={mobileNav[1]} />
              <button onClick={quickAdd} className="group -mt-8 flex flex-col items-center gap-1"><span className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-blue-600 text-white shadow-lg shadow-blue-200 transition group-active:scale-95"><Icon name="plus" className="h-8 w-8" /></span><span className="text-[10px] font-bold text-blue-700">Expense</span></button>
              <MobileLink item={mobileNav[2]} />
              <MobileLink item={mobileNav[3]} />
            </>
          )}
        </div>
      </nav>

      {quickMenu && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-950/35 p-4 pb-28 backdrop-blur-sm lg:hidden" onMouseDown={(event) => event.target === event.currentTarget && setQuickMenu(false)}>
          <div className="mx-auto w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-black">Quick add</h2><p className="text-sm text-stone-500">Capture spending while it is fresh.</p></div><button onClick={() => setQuickMenu(false)} className="h-9 w-9 rounded-full bg-stone-100 text-xl text-stone-500">×</button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <button disabled={isManagedUser && !access.addExpenses} onClick={() => chooseQuickAction(isManagedUser ? `${managedHome}?new=expense` : '/transactions?new=expense')} className="flex items-center gap-4 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-left disabled:opacity-40"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white"><Icon name="money" className="h-6 w-6" /></span><span><span className="block font-bold text-blue-950">Record expense</span><span className="text-xs text-blue-700">Enter amount and category</span></span></button>
              {(!isManagedUser || access.scanReceipts) && <button onClick={() => chooseQuickAction('/receipts')} className="flex items-center gap-4 rounded-2xl border border-cyan-100 bg-cyan-50 p-4 text-left"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-600 text-white"><Icon name="receipt" className="h-6 w-6" /></span><span><span className="block font-bold text-cyan-950">Scan receipt</span><span className="text-xs text-cyan-700">Open camera or upload</span></span></button>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MobileLink({ item }) {
  return <NavLink to={item.to} end={item.end} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-end gap-1 rounded-xl px-1 pb-1 text-[10px] font-bold transition ${isActive ? 'text-blue-600' : 'text-stone-400'}`}><Icon name={item.icon} className="h-6 w-6" />{item.label}</NavLink>
}
