import { useMemo } from 'react'
import { Field, inputClass } from './ui'
import { DEFAULT_CATEGORIES } from '../lib/format'
import { useData } from '../context/DataContext'

export function resolveCategory(form) {
  return form.category === 'Other' ? form.otherCategory.trim() : form.category
}

export default function CategoryFields({ value, onChange }) {
  const { settings } = useData()
  const configuredCategories = settings?.categories?.length ? settings.categories : DEFAULT_CATEGORIES
  const categories = useMemo(() => {
    const selected = value.category
    return selected && selected !== 'Other' && !configuredCategories.includes(selected)
      ? [...configuredCategories.filter((category) => category !== 'Other'), selected, 'Other']
      : configuredCategories
  }, [value.category, configuredCategories])
  const suggestions = settings?.subcategories?.[value.category] || []
  const allocated = (value.subcategoryAmounts || []).reduce((sum, amount) => sum + (Number(amount) || 0), 0)
  const total = Number(value.amount ?? value.total) || 0

  function update(patch) {
    onChange({ ...value, ...patch })
  }

  function updateSubcategory(index, text) {
    update({
      subcategories: value.subcategories.map((item, itemIndex) =>
        itemIndex === index ? text : item,
      ),
    })
  }

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
      <Field label="Category">
        <select
          className={inputClass}
          value={value.category}
          onChange={(event) => update({ category: event.target.value, otherCategory: '' })}
        >
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>
      </Field>

      {value.category === 'Other' && (
        <Field label="Specify other category">
          <input
            className={inputClass}
            required
            value={value.otherCategory}
            onChange={(event) => update({ otherCategory: event.target.value })}
            placeholder="e.g. Pet care"
          />
        </Field>
      )}

      <div className="flex items-center justify-between gap-4 rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm">
        <span>
          <span className="block font-medium text-stone-700">Multiple subcategories</span>
          <span className="block text-xs text-stone-500">Add more detail without changing the main category.</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={value.useSubcategories}
          onClick={() => update({
            useSubcategories: !value.useSubcategories,
            subcategories: value.useSubcategories ? [] : value.subcategories.length ? value.subcategories : [''],
            subcategoryAmounts: value.useSubcategories ? [] : value.subcategoryAmounts?.length ? value.subcategoryAmounts : [''],
          })}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-200 ${
            value.useSubcategories ? 'bg-sky-500' : 'bg-stone-300'
          }`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            value.useSubcategories ? 'translate-x-6' : 'translate-x-1'
          }`} />
        </button>
      </div>

      {value.useSubcategories && (
        <div className="space-y-2">
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-1">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => !value.subcategories.includes(suggestion) && update({ subcategories: [...value.subcategories, suggestion], subcategoryAmounts: [...(value.subcategoryAmounts || []), ''] })}
                  className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  + {suggestion}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] gap-2 px-0.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            <span>Subcategory</span><span>Amount</span><span />
          </div>
          {value.subcategories.map((subcategory, index) => (
            <div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_7rem_2.5rem] items-center gap-2">
              <input
                className={`${inputClass} min-w-0`}
                value={subcategory}
                onChange={(event) => updateSubcategory(index, event.target.value)}
                placeholder="e.g. Vegetables"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                className={`${inputClass} min-w-0`}
                value={value.subcategoryAmounts?.[index] ?? ''}
                onChange={(event) => update({
                  subcategoryAmounts: value.subcategories.map((_, itemIndex) => itemIndex === index ? event.target.value : value.subcategoryAmounts?.[itemIndex] ?? ''),
                })}
                placeholder="0.00"
                aria-label={`Amount for subcategory ${index + 1}`}
              />
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-400 hover:bg-white hover:text-red-700"
                onClick={() => update({
                  subcategories: value.subcategories.filter((_, itemIndex) => itemIndex !== index),
                  subcategoryAmounts: (value.subcategoryAmounts || []).filter((_, itemIndex) => itemIndex !== index),
                })}
                aria-label={`Remove subcategory ${index + 1}`}
              >
                ×
              </button>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs">
            <span className="text-stone-500">Allocated: <strong className="text-stone-800">{allocated.toFixed(2)}</strong></span>
            {total > 0 && <span className={allocated > total ? 'font-semibold text-red-700' : 'text-stone-500'}>Remaining: <strong>{(total - allocated).toFixed(2)}</strong></span>}
          </div>
          <button
            type="button"
            className="text-sm font-medium text-sky-700 hover:underline"
            onClick={() => update({ subcategories: [...value.subcategories, ''], subcategoryAmounts: [...(value.subcategoryAmounts || []), ''] })}
          >
            + Add subcategory
          </button>
        </div>
      )}
    </div>
  )
}

export function categoryFormDefaults(category = DEFAULT_CATEGORIES[0], subcategories = [], breakdown = []) {
  const isDefault = DEFAULT_CATEGORIES.includes(category)
  return {
    category: isDefault ? category : 'Other',
    otherCategory: isDefault ? '' : category || '',
    useSubcategories: subcategories.length > 0,
    subcategories: subcategories.length ? subcategories : [],
    subcategoryAmounts: subcategories.map((name) => breakdown.find((entry) => entry.name === name)?.amount ?? ''),
  }
}

export function cleanSubcategories(form) {
  if (!form.useSubcategories) return []
  return form.subcategories.map((item) => item.trim()).filter(Boolean)
}

export function cleanSubcategoryBreakdown(form) {
  if (!form.useSubcategories) return []
  return form.subcategories.map((name, index) => ({
    name: name.trim(),
    amount: Number(form.subcategoryAmounts?.[index]) || 0,
  })).filter((entry) => entry.name && entry.amount > 0)
}
