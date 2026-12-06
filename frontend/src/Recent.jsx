// Recent reviews in this browser: each card shows the request's first words, how much it had settled, and when.
import { useState } from 'react'

export function Recent({ list, onOpen, onRemove, onClear }) {
  const [now] = useState(Date.now)
  if (!list.length) return null
  const when = (at) => {
    const m = Math.round((now - at) / 60000)
    if (m < 1) return 'just now'
    if (m < 60) return `${m} min ago`
    if (m < 60 * 24) return `${Math.round(m / 60)} h ago`
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  }
  return (
    <section className="rise-block mt-12" style={{ '--d': '.85s' }} aria-labelledby="recent">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="recent" className="font-semibold">Your recent reviews</h2>
        <button type="button" onClick={onClear} className="text-sm text-muted underline underline-offset-2 hover:text-pen-deep">Clear all</button>
      </div>
      <p className="mt-1 text-sm text-muted">Kept in this browser only. Nothing is stored on the server.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {list.map((r) => {
          // With saved work, count what is settled now (edits and replies included); otherwise what the review found.
          const fields = (r.state?.fields ?? r.review.brief).filter((f) => f.decision !== 'other')
          const settled = fields.filter((f) => f.value?.trim() && f.value !== 'To be confirmed').length
          const replies = r.state?.rounds?.length || 0
          return (
            <li key={r.id} className="recent-card group relative rounded-xl border border-line bg-paper p-4 pr-10">
              <button type="button" onClick={() => onOpen(r)} className="block w-full text-left after:absolute after:inset-0 after:rounded-xl">
                <span className="block text-xs text-muted">{r.review.project_label} · {when(r.at)}</span>
                <span className="mt-1 line-clamp-2 font-mono text-sm leading-6 text-ink">{r.text}</span>
                <span className="mt-3 flex items-center gap-2 text-xs font-semibold text-green">
                  <span className="flex gap-0.5" aria-hidden="true">
                    {fields.map((f, i) => <span key={f.decision} className={`h-1.5 w-3 rounded-sm ${i < settled ? 'bg-green' : 'bg-line'}`} />)}
                  </span>
                  {settled} of {fields.length} settled{replies ? ` · ${replies} ${replies === 1 ? 'reply' : 'replies'} read` : ''}
                </span>
              </button>
              <button type="button" onClick={() => onRemove(r.id)} aria-label={`Remove “${r.text.slice(0, 30)}…” from recent reviews`}
                className="absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full text-muted opacity-60 hover:bg-pen-soft hover:text-pen-deep hover:opacity-100 focus-visible:opacity-100">×</button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
