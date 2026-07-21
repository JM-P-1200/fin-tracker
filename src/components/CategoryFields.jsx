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

      <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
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
          className={`relative h-6 w-11 rounded-full transition-colors ${
            value.useSubcategories ? 'bg-sky-500' : 'bg-stone-300'
          }`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            value.useSubcategories ? 'translate-x-5' : 'translate-x-0.5'
          }`} />
        </button>
      </label>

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
          {value.subcategories.map((subcategory, index) => (
            <div key={index} className="flex gap-2">
              <input
                className={inputClass}
                value={subcategory}
                onChange={(event) => updateSubcategory(index, event.target.value)}
                placeholder={`Subcategory ${index + 1}`}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                className={`${inputClass} w-28 shrink-0`}
                value={value.subcategoryAmounts?.[index] ?? ''}
                onChange={(event) => update({
                  subcategoryAmounts: value.subcategories.map((_, itemIndex) => itemIndex === index ? event.target.value : value.subcategoryAmounts?.[itemIndex] ?? ''),
                })}
                placeholder="Amount"
                aria-label={`Amount for subcategory ${index + 1}`}
              />
              <button
                type="button"
                className="rounded-lg px-2 text-stone-400 hover:bg-white hover:text-red-700"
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
