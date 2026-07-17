import { PageHeader, Card } from '../components/ui'

const IDEAS = [
  {
    icon: '🧾',
    title: 'Invoices',
    body: 'Create and send invoices, track who has paid, and roll payments straight into your cash-in history.',
  },
  {
    icon: '📱',
    title: 'Receive e-money',
    body: 'Accept GCash / Maya / bank transfers and have them appear automatically as cash in.',
  },
]

export default function ComingSoonPage() {
  return (
    <div>
      <PageHeader
        title="Coming soon"
        subtitle="Planned features — the data model is already designed to support them."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {IDEAS.map((idea) => (
          <Card key={idea.title}>
            <div className="mb-2 text-2xl" aria-hidden>{idea.icon}</div>
            <h2 className="mb-1 font-semibold">{idea.title}</h2>
            <p className="text-sm text-stone-600">{idea.body}</p>
          </Card>
        ))}
      </div>
    </div>
  )
}
