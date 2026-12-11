// The quote, worked out from the brief. Plain functions (no React), so they are tested with `node --test`.
//
// The rule is the same as the brief's: nothing is invented. Every line item is a settled decision (or a checklist item),
// and says where the client said it; the user only adds prices. Terms are the settled answers, word for word; a term
// the client has not settled reads "To be confirmed", and the quote says it is a draft.

export const TBC = 'To be confirmed'

// Decisions that are the work itself (priced lines), and decisions that are terms of the work (written in, not priced).
const SCOPE = ['deliverable', 'pages', 'features', 'platforms', 'accounts', 'formats', 'concepts', 'length', 'volume', 'other']
const TERMS = {
  deadline: 'Delivery by',
  revisions: 'Rounds of changes',
  done: 'Accepted when',
  content: 'Content from the client',
  footage: 'Raw material',
  hosting: 'Domain and hosting',
  style: 'Look and feel',
  brand: 'Brand name and use',
  platform: 'Posted on',
  topics: 'Topics',
  tone: 'Tone of voice',
}
// What one of each line is, so "4 × ₹2,000" reads as four pages.
const UNIT = { pages: 'page', platforms: 'platform', concepts: 'concept', volume: 'piece' }
const SMALL = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 }

// How many of a thing a settled answer names: "Home, menu, about and contact" is 4 pages, "5 pages" is 5,
// "three concepts" is 3, "Android and iPhone" is 2 platforms. Anything else is 1.
export function countOf(decision, value) {
  const v = value.toLowerCase()
  if (!['pages', 'platforms', 'concepts', 'volume'].includes(decision)) return 1
  const n = v.match(/\b(\d{1,3})\b/) || v.match(new RegExp(`\\b(${Object.keys(SMALL).join('|')})\\b`))
  if (n && decision !== 'platforms') return Number(n[1]) || SMALL[n[1]]
  if (decision === 'pages' || decision === 'platforms') return v.split(/\s*(?:,|;|\/|&|\band\b|\baur\b)\s*/).filter((s) => s.trim()).length || 1
  return 1
}

// What the client's own words gave a brief field: the request's value, or the answer a reply settled. A brief from
// before this was kept has no record of it: its value is the client's if the client's words are attached to it.
export const clientValue = (f) => (f.client !== undefined ? f.client
  : f.sources?.length || f.replies?.length ? f.value : '')

// A value the freelancer typed: "added" when the client never said it (a call, a guess), "edited" when it rewords what
// the client said. It still counts as decided, but it is never shown as the client's own words.
export function byYou(f) {
  const v = (f.value || '').trim()
  if (!v) return ''
  const c = (clientValue(f) || '').trim()
  return v === c ? '' : c ? 'edited' : 'added'
}

const keyOf = (decision, text) => `${decision}:${text.toLowerCase().replace(/\s+/g, ' ').trim()}`
// Where the client said it, the latest first: the reply that settled an answer, before the request that only raised it.
const sourcesOf = (f) => (byYou(f) === 'added' ? [] : [...(f.replies || []).map((q, i) => ({ from: f.vias?.[i] || 'reply', quote: q })).reverse(), ...(f.sources || []).map((q) => ({ from: 'request', quote: q }))])

// The priced lines: one per settled scope decision (a list of features is one line per feature), then any checklist
// item that is not already a line (one the user added). Pages and platforms are one line with a count.
export function linesOf(fields, checklist = []) {
  const lines = []
  for (const d of SCOPE) {
    const f = fields.find((x) => x.decision === d)
    const value = f?.value?.trim()
    if (!value) continue
    const parts = d === 'features' || d === 'other' || d === 'formats' ? value.split(/\s*;\s*/).filter(Boolean) : [value]
    for (const raw of parts) {
      // The brief may already say "Pages: home, menu": the label is written once.
      const part = d === 'pages' || d === 'platforms' ? raw.replace(/^(pages|platforms)\s*:\s*/i, '') : raw
      const text = d === 'pages' ? `Pages: ${part}` : d === 'platforms' ? `Platforms: ${part}` : part
      lines.push({ key: keyOf(d, part), decision: d, text, qty: countOf(d, part), unit: UNIT[d] || '', sources: sourcesOf(f),
        ...(byYou(f) === 'added' && { mine: true }) })
    }
  }
  // A checklist item that repeats an answer, now or before the client changed it, is not a line of the user's own.
  const said = fields.flatMap((f) => [f.value, f.was || '', f.kept || '']).join(' | ').toLowerCase()
  for (const item of checklist) {
    if (said.includes(item.toLowerCase().trim())) continue
    lines.push({ key: keyOf('mine', item), decision: 'mine', text: item, qty: 1, unit: '', sources: [], mine: true })
  }
  return lines
}

// The terms: each settled answer word for word, with where it was said; an open one reads "To be confirmed".
export function termsOf(fields) {
  return fields.filter((f) => TERMS[f.decision]).map((f) => ({
    decision: f.decision, label: TERMS[f.decision], value: f.value.trim() || TBC, open: !f.value.trim(), sources: sourcesOf(f),
    mine: byYou(f) === 'added',
  }))
}

// A budget as a number: "₹22,000 max", "around 20k", "3 lakh", "15 hazaar tak", "$1,500". The last amount named wins
// (a corrected budget is already asked back before it is settled). Below 100 is not money ("2 rounds").
const MULT = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7 }
export function parseMoney(text = '') {
  let amount = null
  for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazaa?r|lakhs?|lacs?|crores?|cr)?(?![a-z])/gi)) {
    const unit = (m[2] || '').toLowerCase().replace(/s$/, '')
    const n = parseFloat(m[1].replace(/,/g, '')) * (MULT[unit] || 1)
    if (n >= 100) amount = n
  }
  if (amount === null) return null
  const currency = /\$|usd|dollar/i.test(text) ? '$' : /€|eur/i.test(text) ? '€' : /£|gbp/i.test(text) ? '£' : '₹'
  return { amount: Math.round(amount), currency, cap: /max|maximum|upper|limit|under|below|within|tak|hard|at most|not more/i.test(text) }
}

export function money(n, currency = '₹') {
  return `${currency}${Math.round(n).toLocaleString(currency === '₹' ? 'en-IN' : 'en-US')}`
}

// The lines with the user's changes applied: a reworded line, a count, a price, a removed line, a line of their own.
// A line with no price of its own takes the user's usual rate for that kind of line, if they have one.
export function priced(lines, q = {}, usual = {}) {
  const out = lines.filter((l) => !(q.removed || []).includes(l.key)).map((l) => ({
    ...l,
    text: q.text?.[l.key] ?? l.text,
    qty: q.qty?.[l.key] ?? l.qty,
    rate: q.rate?.[l.key] ?? usual[l.decision] ?? 0,
  }))
  for (const x of q.extra || []) out.push({ ...x, decision: 'mine', unit: '', sources: [], mine: true })
  return out.map((l) => ({ ...l, amount: (Number(l.qty) || 0) * (Number(l.rate) || 0) }))
}

// The sums, and how the total sits against the client's budget.
export function totals(lines, { advance = 50, budget = null } = {}) {
  const total = lines.reduce((s, l) => s + l.amount, 0)
  const unpriced = lines.filter((l) => !l.amount).length
  const vs = budget && total ? total - budget.amount : null
  return { total, unpriced, advance: Math.round((total * (Number(advance) || 0)) / 100), vs }
}

// The quote as one message, for WhatsApp or email. Every line says it was the client's own words.
export function quoteText({ title, lines, terms, sums, currency, advance, days, name, open }) {
  const out = [`Quote: ${title}${open ? ` (draft: ${open} ${open === 1 ? 'point' : 'points'} still to be confirmed)` : ''}`, '']
  lines.forEach((l, i) => {
    const each = l.qty > 1 ? `${l.qty} × ${money(l.rate, currency)}` : ''
    out.push(`${i + 1}. ${l.text}: ${l.amount ? `${each ? `${each} = ` : ''}${money(l.amount, currency)}` : 'price to follow'}`)
  })
  out.push('', `Total: ${money(sums.total, currency)}`)
  if (sums.advance) out.push(`Advance before work starts: ${advance}% (${money(sums.advance, currency)})`)
  const said = terms.filter((t) => !t.open)
  if (said.length) out.push('', 'As agreed:', ...said.map((t) => `- ${t.label}: ${t.value}`))
  const left = terms.filter((t) => t.open)
  if (left.length) out.push('', 'Still to confirm:', ...left.map((t) => `- ${t.label}`))
  out.push('', `Valid for ${days} days. Everything above is taken from your own messages.`)
  if (name) out.push('', name)
  return out.join('\n')
}

// What the quote screen starts from, and the user's usual rate for each kind of line ("pages", "features"…),
// kept in this browser for the next quote.
export const NEW_QUOTE = { currency: '', advance: 50, days: 15, rate: {}, qty: {}, text: {}, removed: [], extra: [], changes: {} }

export const usualRates = () => JSON.parse(localStorage.getItem('sl_rates') || '{}')

// Everything the quote screen and the printed quote need, worked out once from the brief and the user's prices.
export function quoteOf({ fields, checklist, q }) {
  const budgetField = fields.find((f) => f.decision === 'budget')
  const budget = parseMoney(budgetField?.value || '')
  const currency = q.currency || budget?.currency || '₹'
  const lines = priced(linesOf(fields, checklist), q, usualRates())
  const terms = termsOf(fields)
  const sums = totals(lines, { advance: q.advance, budget: budget && budget.currency === currency ? budget : null })
  return { lines, terms, sums, currency, budget, budgetText: budgetField?.value?.trim() || '' }
}

export const CURRENCIES = ['₹', '$', '€', '£']
