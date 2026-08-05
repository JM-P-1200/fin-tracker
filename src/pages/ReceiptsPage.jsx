import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, RECEIPTS_BUCKET } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { scanReceipt, optimizeReceiptImage } from '../lib/ocr'
import { formatMoney, formatDate, todayISO, DEFAULT_CATEGORIES } from '../lib/format'
import {
  PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote,
} from '../components/ui'
import CategoryFields, {
  categoryFormDefaults, cleanSubcategories, cleanSubcategoryBreakdown, resolveCategory,
} from '../components/CategoryFields'
import ProjectField from '../components/ProjectField'

const emptyDraft = () => ({
  vendor: '',
  receipt_date: todayISO(),
  total: '',
  ...categoryFormDefaults(DEFAULT_CATEGORIES[0]),
  items: [],
  ocr_text: null,
  project_id: '',
})

export default function ReceiptsPage() {
  const [searchParams] = useSearchParams()
  const { receipts, people, peopleManagers, refresh, userId, isManagedUser, isDelegatedAdmin, managedPerson } = useData()
  const managedIds = new Set(peopleManagers.filter((link) => link.manager_user_id === userId && link.active).map((link) => link.person_id))
  const ownPeople = people.filter((person) => person.user_id === userId || managedIds.has(person.id))
  const requestedPersonId = searchParams.get('person')
  const [error, setError] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [draft, setDraft] = useState(null) // opens the review modal
  const [file, setFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState(null) // { receipt, url }
  const fileInput = useRef(null)

  async function onPickFile(e) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    setError(null)
    setScanning(true)
    try {
      const optimized = await optimizeReceiptImage(picked)
      setFile(optimized)
      const { text, parsed } = await scanReceipt(optimized)
      setDraft({
        vendor: parsed.vendor || '',
        receipt_date: parsed.date || todayISO(),
        total: parsed.total != null ? String(parsed.total) : '',
        ...categoryFormDefaults(DEFAULT_CATEGORIES[0]),
        items: parsed.items,
        ocr_text: text,
        project_id: '',
        person_id: isManagedUser ? managedPerson?.id || '' : requestedPersonId || '',
      })
    } catch (err) {
      // OCR failure still lets the user enter the receipt manually.
      setError(`Could not read the image automatically (${err.message}). Enter details below.`)
      setDraft({ ...emptyDraft(), person_id: isManagedUser ? managedPerson?.id || '' : requestedPersonId || '' })
    } finally {
      setScanning(false)
    }
  }

  async function save() {
    if (!draft.total || Number(draft.total) <= 0) {
      setError('Total must be greater than zero.')
      return
    }
    if (cleanSubcategoryBreakdown(draft).reduce((sum, item) => sum + item.amount, 0) > Number(draft.total)) {
      setError('Subcategory amounts cannot exceed the receipt total.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const selectedPerson = people.find((person) => person.id === draft.person_id)
      const recordOwnerId = selectedPerson?.user_id || userId
      let imagePath = null
      if (file) {
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
        imagePath = `${userId}/${crypto.randomUUID()}.${ext}`
        const { error: upErr } = await supabase.storage
          .from(RECEIPTS_BUCKET)
          .upload(imagePath, file, { contentType: file.type || 'image/jpeg' })
        if (upErr) throw upErr
      }
      const { data: receipt, error: rErr } = await supabase
        .from('receipts')
        .insert({
          user_id: draft.person_id ? recordOwnerId : userId,
          vendor: draft.vendor || null,
          receipt_date: draft.receipt_date,
          total: Number(draft.total),
          category: resolveCategory(draft),
          subcategories: cleanSubcategories(draft),
          subcategory_breakdown: cleanSubcategoryBreakdown(draft),
          person_id: draft.person_id || null,
          project_id: draft.project_id || null,
          image_path: imagePath,
          items: draft.items,
          ocr_text: draft.ocr_text,
        })
        .select()
        .single()
      if (rErr) throw rErr

      // Mirror the receipt as an expense so money on hand reflects it.
      const expenseRecord = {
        user_id: draft.person_id ? recordOwnerId : userId,
        amount: Number(draft.total),
        description: draft.vendor ? `Receipt — ${draft.vendor}` : 'Receipt',
        category: resolveCategory(draft),
        subcategories: cleanSubcategories(draft),
        subcategory_breakdown: cleanSubcategoryBreakdown(draft),
        date: draft.receipt_date,
        receipt_id: receipt.id,
        project_id: draft.project_id || null,
      }
      const { error: tErr } = draft.person_id
        ? await supabase.from('person_expenses').insert({ ...expenseRecord, person_id: draft.person_id })
        : await supabase.from('transactions').insert({ ...expenseRecord, type: 'expense' })
      if (tErr) throw tErr

      setDraft(null)
      setFile(null)
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(receipt) {
    if (!window.confirm('Delete this receipt? Its linked expense is removed too.')) return
    setError(null)
    // Deleting the receipt cascades to its linked expense transaction.
    const { error: err } = await supabase.from('receipts').delete().eq('id', receipt.id)
    if (err) return setError(err.message)
    if (receipt.image_path) {
      await supabase.storage.from(RECEIPTS_BUCKET).remove([receipt.image_path])
    }
    refresh()
  }

  async function openImage(receipt) {
    if (!receipt.image_path) return
    const { data, error: err } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .createSignedUrl(receipt.image_path, 300)
    if (err) return setError(err.message)
    setPreview({ receipt, url: data.signedUrl })
  }

  function updateItem(i, patch) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((item, idx) => (idx === i ? { ...item, ...patch } : item)),
    }))
  }

  return (
    <div>
      <PageHeader
        title="Receipts"
        subtitle="Scan a photo of a receipt — date, vendor, items, and total are read automatically."
        action={
          <div className="flex gap-2">
            <Button onClick={() => fileInput.current?.click()} disabled={scanning}>
              {scanning ? 'Reading receipt…' : '📷 Scan receipt'}
            </Button>
            <Button variant="secondary" onClick={() => { setFile(null); setDraft({ ...emptyDraft(), person_id: isManagedUser ? managedPerson?.id || '' : requestedPersonId || '' }) }}>
              Add manually
            </Button>
          </div>
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onPickFile}
      />
      <ErrorNote>{error}</ErrorNote>
      {scanning && (
        <Card className="mb-4 text-sm text-stone-600">
          Running OCR on the image — this can take a few seconds…
        </Card>
      )}

      {receipts.length === 0 ? (
        <EmptyState>No receipts yet. Scan one to get started.</EmptyState>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Vendor</th>
                <th className="p-3 font-medium">For</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 font-medium">Items</th>
                <th className="p-3 text-right font-medium">Total</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r.id} className="border-b border-stone-100 last:border-0">
                  <td className="p-3 whitespace-nowrap">{formatDate(r.receipt_date)}</td>
                  <td className="p-3">{r.vendor || '—'}</td>
                  <td className="p-3">{people.find((person) => person.id === r.person_id)?.name || 'My account'}</td>
                  <td className="p-3">
                    <div>{r.category || '—'}</div>
                    {r.subcategories?.length > 0 && (
                      <div className="mt-1 text-xs text-stone-400">{r.subcategories.join(' · ')}</div>
                    )}
                  </td>
                  <td className="max-w-[260px] truncate p-3 text-stone-500">
                    {(r.items || []).map((i) => i.name).join(', ') || '—'}
                  </td>
                  <td className="p-3 text-right font-medium tabular-nums">
                    {formatMoney(r.total)}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    {r.image_path && (
                      <button
                        onClick={() => openImage(r)}
                        className="mr-2 text-stone-500 underline-offset-2 hover:underline"
                      >
                        View
                      </button>
                    )}
                    {(!isManagedUser || (isDelegatedAdmin && r.user_id === userId)) && <button
                      onClick={() => remove(r)}
                      className="text-red-700 underline-offset-2 hover:underline"
                    >
                      Delete
                    </button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {draft && (
        <Modal
          title={file ? 'Review scanned receipt' : 'Add receipt'}
          onClose={() => { setDraft(null); setFile(null) }}
          wide
        >
          <p className="mb-4 text-sm text-stone-500">
            {file
              ? 'Check what the scanner found and fix anything it misread before saving.'
              : 'Enter the receipt details.'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {!isManagedUser && (
              <Field label="Expense owner">
                <select className={inputClass} value={draft.person_id || ''} onChange={(e) => setDraft({ ...draft, person_id: e.target.value })}>
                  <option value="">My account</option>
                  {ownPeople.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.position || 'Member'}</option>)}
                </select>
              </Field>
            )}
            <Field label="Vendor / store">
              <input
                className={inputClass}
                value={draft.vendor}
                onChange={(e) => setDraft({ ...draft, vendor: e.target.value })}
              />
            </Field>
            <Field label="Receipt date">
              <input
                type="date"
                className={inputClass}
                value={draft.receipt_date}
                onChange={(e) => setDraft({ ...draft, receipt_date: e.target.value })}
              />
            </Field>
            <Field label="Total">
              <input
                type="number"
                step="0.01"
                min="0"
                className={inputClass}
                value={draft.total}
                onChange={(e) => setDraft({ ...draft, total: e.target.value })}
              />
            </Field>
          </div>

          <div className="mt-3">
            <CategoryFields value={draft} onChange={setDraft} />
          </div>
          <div className="mt-3"><ProjectField value={draft.project_id} onChange={(project_id) => setDraft({ ...draft, project_id })} /></div>

          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium text-stone-700">Items</span>
              <button
                onClick={() =>
                  setDraft((d) => ({ ...d, items: [...d.items, { name: '', price: 0 }] }))
                }
                className="text-sm text-stone-600 underline-offset-2 hover:underline"
              >
                + Add item
              </button>
            </div>
            {draft.items.length === 0 ? (
              <p className="text-sm text-stone-400">No line items detected.</p>
            ) : (
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {draft.items.map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      className={inputClass}
                      placeholder="Item"
                      value={item.name}
                      onChange={(e) => updateItem(i, { name: e.target.value })}
                    />
                    <input
                      type="number"
                      step="0.01"
                      className={`${inputClass} w-28 shrink-0`}
                      value={item.price}
                      onChange={(e) => updateItem(i, { price: Number(e.target.value) })}
                    />
                    <button
                      onClick={() =>
                        setDraft((d) => ({ ...d, items: d.items.filter((_, idx) => idx !== i) }))
                      }
                      className="shrink-0 px-1 text-stone-400 hover:text-red-700"
                      aria-label="Remove item"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setDraft(null); setFile(null) }}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save receipt'}
            </Button>
          </div>
        </Modal>
      )}

      {preview && (
        <Modal
          title={preview.receipt.vendor || 'Receipt image'}
          onClose={() => setPreview(null)}
          wide
        >
          <img
            src={preview.url}
            alt={`Receipt from ${preview.receipt.vendor || 'unknown vendor'}`}
            className="max-h-[70vh] w-full rounded-lg object-contain"
          />
        </Modal>
      )}
    </div>
  )
}
