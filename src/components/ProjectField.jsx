import { useData } from '../context/DataContext'
import { Field, inputClass } from './ui'

export default function ProjectField({ value, onChange, optional = true }) {
  const { projects } = useData()
  const activeProjects = projects.filter((project) => project.status === 'active')
  if (!activeProjects.length) return null
  return <Field label={`Project / management${optional ? ' (optional)' : ''}`}>
    <select className={inputClass} value={value || ''} onChange={(event) => onChange(event.target.value)}>
      {optional && <option value="">No project</option>}
      {activeProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
    </select>
  </Field>
}
