import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../context/DataContext'
import { formatMoney, todayISO } from '../lib/format'
import { PageHeader, Card, Button, Field, inputClass, Modal, EmptyState, ErrorNote } from '../components/ui'

const emptyProject = () => ({ name: '', description: '', budget: '', start_date: todayISO(), end_date: '' })

export default function ProjectsPage() {
  const { projects, projectAllocations, totals, refresh, userId } = useData()
  const people = totals.perPerson.filter((person) => person.user_id === userId && !person.archived_at)
  const [projectForm, setProjectForm] = useState(null)
  const [allocation, setAllocation] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function saveProject(event) {
    event.preventDefault()
    setBusy(true); setError(null)
    const payload = {
      user_id: userId,
      name: projectForm.name.trim(),
      description: projectForm.description.trim() || null,
      budget: Number(projectForm.budget) || 0,
      start_date: projectForm.start_date || null,
      end_date: projectForm.end_date || null,
      updated_at: new Date().toISOString(),
    }
    const query = projectForm.id
      ? supabase.from('finance_projects').update(payload).eq('id', projectForm.id)
      : supabase.from('finance_projects').insert(payload)
    const { error: saveError } = await query
    setBusy(false)
    if (saveError) return setError(saveError.message)
    setProjectForm(null); await refresh()
  }

  async function saveAllocation(event) {
    event.preventDefault()
    setBusy(true); setError(null)
    const { error: saveError } = await supabase.from('project_allocations').upsert({
      user_id: userId,
      project_id: allocation.project_id,
      person_id: allocation.person_id,
      amount: Number(allocation.amount),
      note: allocation.note?.trim() || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'project_id,person_id' })
    setBusy(false)
    if (saveError) return setError(saveError.message)
    setAllocation(null); await refresh()
  }

  async function archiveProject(project) {
    const { error: archiveError } = await supabase.from('finance_projects').update({ status: 'archived', updated_at: new Date().toISOString() }).eq('id', project.id)
    if (archiveError) return setError(archiveError.message)
    await refresh()
  }

  return <div>
    <PageHeader title="Projects & Delegation" subtitle="Create managed budgets and allocate responsibility to people without recording a cash transfer until money is actually handed out." action={<Button onClick={() => setProjectForm(emptyProject())}>+ New project</Button>} />
    <ErrorNote>{error}</ErrorNote>
    {projects.filter((project) => project.status !== 'archived').length === 0 ? <EmptyState>No active projects yet.</EmptyState> : (
      <div className="grid gap-4 lg:grid-cols-2">
        {projects.filter((project) => project.status !== 'archived').map((project) => {
          const rows = projectAllocations.filter((item) => item.project_id === project.id)
          const allocated = rows.reduce((sum, item) => sum + Number(item.amount), 0)
          return <Card key={project.id}>
            <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold">{project.name}</h2><p className="mt-1 text-sm text-stone-500">{project.description || 'No description'}</p></div><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">{project.status}</span></div>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-sm"><div><div className="text-xs text-stone-500">Budget</div><strong>{formatMoney(project.budget)}</strong></div><div><div className="text-xs text-stone-500">Allocated</div><strong>{formatMoney(allocated)}</strong></div><div><div className="text-xs text-stone-500">Available</div><strong className={allocated > Number(project.budget) ? 'text-red-700' : ''}>{formatMoney(Number(project.budget) - allocated)}</strong></div></div>
            <div className="mt-4 space-y-2">{rows.map((row) => <div key={row.id} className="flex items-center justify-between rounded-lg border border-stone-100 px-3 py-2 text-sm"><span>{people.find((person) => person.id === row.person_id)?.name || 'Archived member'}</span><span className="font-semibold tabular-nums">{formatMoney(row.amount)}</span></div>)}</div>
            <div className="mt-4 flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setAllocation({ project_id: project.id, person_id: people[0]?.id || '', amount: '', note: '' })} disabled={!people.length}>Allocate member</Button><Button variant="ghost" onClick={() => setProjectForm({ ...project, budget: String(project.budget) })}>Edit</Button><Button variant="ghost" onClick={() => archiveProject(project)}>Archive</Button></div>
          </Card>
        })}
      </div>
    )}

    {projectForm && <Modal title={projectForm.id ? 'Edit project' : 'Create project'} onClose={() => setProjectForm(null)} wide><form onSubmit={saveProject} className="grid gap-4 sm:grid-cols-2"><Field label="Project name"><input required className={inputClass} value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} /></Field><Field label="Budget"><input required type="number" min="0" step="0.01" className={inputClass} value={projectForm.budget} onChange={(e) => setProjectForm({ ...projectForm, budget: e.target.value })} /></Field><Field label="Start date"><input type="date" className={inputClass} value={projectForm.start_date || ''} onChange={(e) => setProjectForm({ ...projectForm, start_date: e.target.value })} /></Field><Field label="End date"><input type="date" className={inputClass} value={projectForm.end_date || ''} onChange={(e) => setProjectForm({ ...projectForm, end_date: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Description"><textarea className={`${inputClass} min-h-24`} value={projectForm.description || ''} onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })} /></Field></div><div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="secondary" onClick={() => setProjectForm(null)}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : 'Save project'}</Button></div></form></Modal>}

    {allocation && <Modal title="Allocate project budget" onClose={() => setAllocation(null)}><form onSubmit={saveAllocation} className="space-y-4"><Field label="Member"><select required className={inputClass} value={allocation.person_id} onChange={(e) => setAllocation({ ...allocation, person_id: e.target.value })}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field><Field label="Allocated amount"><input required type="number" min="0.01" step="0.01" className={inputClass} value={allocation.amount} onChange={(e) => setAllocation({ ...allocation, amount: e.target.value })} /></Field><Field label="Delegation note"><input className={inputClass} value={allocation.note} onChange={(e) => setAllocation({ ...allocation, note: e.target.value })} placeholder="Responsibility or intended use" /></Field><div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setAllocation(null)}>Cancel</Button><Button disabled={busy}>Save allocation</Button></div></form></Modal>}
  </div>
}
