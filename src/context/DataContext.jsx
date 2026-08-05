import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { DEFAULT_CATEGORIES } from '../lib/format'

const DataContext = createContext(null)

const sum = (rows, pick = (r) => r.amount) =>
  rows.reduce((acc, r) => acc + (Number(pick(r)) || 0), 0)

export function DataProvider({ children }) {
  const { session } = useAuth()
  const userId = session?.user?.id
  const [state, setState] = useState({
    loading: true,
    error: null,
    transactions: [],
    receipts: [],
    people: [],
    handouts: [],
    personExpenses: [],
    peopleManagers: [],
    projects: [],
    projectAllocations: [],
    settings: { categories: DEFAULT_CATEGORIES, subcategories: {} },
    preferences: { hideMoneyOnHand: false },
  })

  const refresh = useCallback(async () => {
    if (!userId) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      // Links invited people on first login when their auth email matches the
      // access email assigned by the account owner. Older schemas may not have
      // the function yet, so data loading remains the source of truth.
      await supabase.rpc('link_my_person_access')
      await supabase.rpc('link_my_people_management')
      const [transactions, receipts, people, handouts, personExpenses, peopleManagers, projects, projectAllocations] = await Promise.all([
        supabase.from('transactions').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('receipts').select('*').order('receipt_date', { ascending: false }),
        supabase.from('people').select('*').order('name'),
        supabase.from('handouts').select('*').order('date', { ascending: false }),
        supabase.from('person_expenses').select('*').order('date', { ascending: false }),
        supabase.from('people_managers').select('*').order('created_at'),
        supabase.from('finance_projects').select('*').order('created_at', { ascending: false }),
        supabase.from('project_allocations').select('*').order('created_at', { ascending: false }),
      ])
      const firstError = [transactions, receipts, people, handouts, personExpenses, peopleManagers, projects, projectAllocations]
        .find((r) => r.error)?.error
      if (firstError) throw firstError
      const managedPerson = people.data.find(
        (person) => person.account_user_id === userId && person.user_id !== userId,
      ) || null
      const settingsOwnerId = managedPerson?.is_admin ? userId : managedPerson?.user_id || userId
      const [settingsResponse, preferencesResponse, categoriesResponse, subcategoriesResponse] = await Promise.all([
        supabase.from('user_settings').select('categories, subcategories').eq('user_id', settingsOwnerId).maybeSingle(),
        supabase.from('user_settings').select('hide_money_on_hand, google_sheet_id, google_sheet_last_sync_at').eq('user_id', userId).maybeSingle(),
        supabase.from('finance_categories').select('*').eq('user_id', settingsOwnerId).eq('active', true).order('sort_order').order('name'),
        supabase.from('finance_subcategories').select('*').eq('user_id', settingsOwnerId).eq('active', true).order('sort_order').order('name'),
      ])
      if (settingsResponse.error) throw settingsResponse.error
      if (preferencesResponse.error) throw preferencesResponse.error
      if (categoriesResponse.error) throw categoriesResponse.error
      if (subcategoriesResponse.error) throw subcategoriesResponse.error
      const normalizedCategories = categoriesResponse.data || []
      const normalizedSubcategories = Object.fromEntries(normalizedCategories.map((category) => [
        category.name,
        (subcategoriesResponse.data || []).filter((item) => item.category_id === category.id).map((item) => item.name),
      ]))
      setState({
        loading: false,
        error: null,
        transactions: transactions.data,
        receipts: receipts.data,
        people: people.data,
        handouts: handouts.data,
        personExpenses: personExpenses.data,
        peopleManagers: peopleManagers.data,
        projects: projects.data,
        projectAllocations: projectAllocations.data,
        settings: normalizedCategories.length ? { categories: normalizedCategories.map((category) => category.name), subcategories: normalizedSubcategories } : settingsResponse.data || { categories: DEFAULT_CATEGORIES, subcategories: {} },
        preferences: {
          hideMoneyOnHand: preferencesResponse.data?.hide_money_on_hand || false,
          googleSheetId: preferencesResponse.data?.google_sheet_id || '',
          googleSheetLastSyncAt: preferencesResponse.data?.google_sheet_last_sync_at || null,
        },
      })
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message || 'Failed to load data' }))
    }
  }, [userId])

  useEffect(() => {
    refresh()
  }, [refresh])

  const totals = useMemo(() => {
    const { transactions, handouts, personExpenses } = state
    const cashIn = sum(transactions.filter((t) => t.type === 'cash_in'))
    const personalExpenses = sum(transactions.filter((t) => t.type === 'expense'))
    const adjustments = sum(transactions.filter((t) => t.type === 'adjustment'))
    const totalHandedOut = sum(handouts)
    const totalPersonExpenses = sum(personExpenses)
    const moneyOnHand = cashIn + adjustments - personalExpenses - totalHandedOut

    // Per-person: given, spent, balance still on their hands
    const perPerson = state.people.map((p) => {
      const given = sum(handouts.filter((h) => h.person_id === p.id))
      const spent = sum(personExpenses.filter((e) => e.person_id === p.id))
      return { ...p, given, spent, balance: given - spent }
    })
    const totalPersonBalances = sum(perPerson, (p) => p.balance)

    return {
      cashIn,
      adjustments,
      personalExpenses,
      totalHandedOut,
      totalPersonExpenses,
      totalPersonBalances,
      moneyOnHand,
      // Feature 4 tally: everything the cash-in should account for.
      totalExpenses: personalExpenses + totalPersonExpenses,
      accountedFor: moneyOnHand + personalExpenses + totalPersonExpenses + totalPersonBalances,
      perPerson,
    }
  }, [state])

  const managedPerson = state.people.find(
    (person) => person.account_user_id === userId && person.user_id !== userId,
  ) || null
  const value = {
    ...state,
    totals,
    refresh,
    userId,
    managedPerson,
    isManagedUser: Boolean(managedPerson),
    isDelegatedAdmin: Boolean(managedPerson?.is_admin && managedPerson?.can_manage_people),
    ownerUserId: managedPerson?.user_id || userId,
    access: managedPerson ? {
      enabled: managedPerson.access_enabled,
      viewBalance: managedPerson.can_view_balance,
      viewHandouts: managedPerson.can_view_handouts,
      viewExpenses: managedPerson.can_view_expenses,
      addExpenses: managedPerson.can_add_expenses,
      managePeople: managedPerson.can_manage_people,
      scanReceipts: managedPerson.can_scan_receipts,
      admin: managedPerson.is_admin,
    } : {
      enabled: true, viewBalance: true, viewHandouts: true, viewExpenses: true, addExpenses: true,
      managePeople: true, scanReceipts: true, admin: true,
    },
  }
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData() {
  return useContext(DataContext)
}
