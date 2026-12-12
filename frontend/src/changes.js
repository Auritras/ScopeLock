// The scope change radar: every answer the client changed after it was agreed, across all their replies, with what
// each change does to the quote. The freelancer accepts a change or keeps the earlier answer.
import { linesOf, priced, swapItems, termsOf, totals } from './quote.js'

// Each change, oldest first. `after` is '' when the client reopened a settled answer by saying something vague.
// `calls` holds the freelancer's choices ({ [id]: 'accepted' | 'kept' }). A change a later reply changed again is
// 'replaced': only the latest change to a decision can be accepted or turned down.
export function changesOf(rounds = [], calls = {}) {
  const out = []
  rounds.forEach((r, i) => {
    for (const a of r.result?.answers || []) {
      if (!a.was) continue
      out.push({
        id: `${i}:${a.decision}`, round: i + 1, via: r.via?.kind || 'reply', decision: a.decision, label: a.label,
        before: a.was, after: a.status === 'answered' || a.status === 'changed' ? a.value : '', quote: a.quote,
      })
    }
  })
  return out.map((c) => {
    const replaced = out.some((d) => d.decision === c.decision && d.round > c.round)
    return { ...c, call: replaced ? 'replaced' : calls[c.id] || 'pending' }
  })
}

// What a change does to the quote: compares the quote as it is with the same quote had the earlier answer stood.
// Lines are matched by their wording; the total is compared only when both versions have prices.
export function effectOf(change, fields, checklist = [], q = {}, usual = {}) {
  const now = fields
  const was = fields.map((f) => (f.decision === change.decision ? { ...f, value: change.before, client: change.before } : f))
  const quoteOf = (fs, list) => {
    const lines = priced(linesOf(fs, list), q, usual)
    return { lines, terms: termsOf(fs), total: totals(lines).total }
  }
  // the checklist as it would be had the earlier answer stood: the change's items off, the earlier ones back
  const a = quoteOf(was, swapItems(checklist, change.decision, change.after, change.before))
  const b = quoteOf(now, checklist)
  const texts = (x) => x.lines.map((l) => l.text)
  const added = texts(b).filter((t) => !texts(a).includes(t))
  const removed = texts(a).filter((t) => !texts(b).includes(t))
  const term = (x) => x.terms.find((t) => t.decision === change.decision)
  const terms = term(a) && term(b) && term(a).value !== term(b).value ? { label: term(b).label, from: term(a).value, to: term(b).value } : null
  return { added, removed, terms, delta: a.total && b.total ? b.total - a.total : 0 }
}

// The brief fields once the freelancer keeps the earlier answer, or takes the change back after all. A kept answer
// does not cite the words that asked to change it: they move to `kept` ({ value, quote, via }) and come back if the
// change is taken.
export function keepEarlier(fields, change) {
  return fields.map((f) => {
    if (f.decision !== change.decision || f.kept) return f
    const at = f.replies.lastIndexOf(change.quote)
    const replies = at < 0 ? f.replies : f.replies.filter((_, i) => i !== at)
    const vias = at < 0 || !f.vias ? f.vias : f.vias.filter((_, i) => i !== at)
    return { ...f, value: change.before, client: change.before, status: 'confirmed', replies, vias,
      kept: { value: change.after || 'something vaguer', quote: change.quote, via: change.via } }
  })
}

export function takeChange(fields, change) {
  return fields.map((f) => {
    if (f.decision !== change.decision) return f
    const { kept, ...rest } = f
    const back = kept?.quote && !rest.replies.includes(kept.quote)
    const replies = back ? [...rest.replies, kept.quote] : rest.replies
    const vias = back ? [...(rest.vias || rest.replies.map(() => 'reply')), kept.via || 'reply'] : rest.vias
    return change.after ? { ...rest, replies, vias, value: change.after, client: change.after, status: 'confirmed' }
      : { ...rest, replies, vias, value: '', client: '', status: 'unclear' }
  })
}
