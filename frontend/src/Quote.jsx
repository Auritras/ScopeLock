import { useState } from 'react'
import { SwapButton } from './Buttons.jsx'
import { copyText } from './lib.js'
import { CURRENCIES, TBC, money, quoteText, usualRates } from './quote.js'
import { Was } from './Reply.jsx'

const from = (s) => `Client’s ${s.from}: “${s.quote}”`

export function Quote({ changes = [], onChange, title, quote, q, setQ, open, openLabels, name, onAsk, say }) {
  const { lines, terms, sums, currency, budget, budgetText } = quote
  const [draft, setDraft] = useState({ text: '', rate: '' })
  const set = (part, key, value) => setQ((x) => ({ ...x, [part]: { ...x[part], [key]: value } }))
  const num = (v) => Math.max(0, Number(String(v).replace(/[^\d.]/g, '')) || 0)
  const setRate = (l, v) => {
    const rate = num(v)
    if (l.key.startsWith('x-')) return setQ((x) => ({ ...x, extra: x.extra.map((e) => (e.key === l.key ? { ...e, rate } : e)) }))
    set('rate', l.key, rate)
    if (rate && !l.mine) localStorage.setItem('sl_rates', JSON.stringify({ ...usualRates(), [l.decision]: rate }))
  }
  // A count past 999 is a typo, not a job.
  const setQty = (l, v) => (l.key.startsWith('x-')
    ? setQ((x) => ({ ...x, extra: x.extra.map((e) => (e.key === l.key ? { ...e, qty: Math.min(999, num(v)) } : e)) }))
    : set('qty', l.key, Math.min(999, num(v))))
  const remove = (l) => {
    const before = q
    setQ((x) => (l.key.startsWith('x-') ? { ...x, extra: x.extra.filter((e) => e.key !== l.key) } : { ...x, removed: [...x.removed, l.key] }))
    say(`Removed “${l.text}”`, () => setQ(before))
  }
  const add = () => {
    if (!draft.text.trim()) return
    setQ((x) => ({ ...x, extra: [...x.extra, { key: `x-${Date.now()}`, text: draft.text.trim(), qty: 1, rate: num(draft.rate) }] }))
    setDraft({ text: '', rate: '' })
  }
  const text = quoteText({ title, lines, terms, sums, currency, advance: q.advance, days: q.days, name: name.trim(), open })
  const field = 'rounded-lg border border-line bg-paper px-2.5 py-1.5 focus:border-green focus:outline-none'

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <h3 className="font-display text-2xl text-green">Quote</h3>
        {open > 0
          ? <span className="stamp inline-block rotate-[-4deg] border-[3px] border-pen px-3 py-1 font-mono text-sm font-medium tracking-wide text-pen-deep">Draft: {open} to be confirmed</span>
          : <span className="stamp stamp-ready inline-block border-[3px] border-green px-3 py-1 font-mono text-sm font-medium tracking-wide text-green">Ready to send</span>}
        <div className="grid w-full grid-cols-3 gap-2 whitespace-nowrap sm:ml-auto sm:flex sm:w-auto">
          <SwapButton onClick={async () => (await copyText(text)) || (say('Copy failed: select the text and copy it'), false)} done="Copied" disabled={!lines.length} className="rounded-lg bg-green px-3 py-2 text-sm font-semibold text-bone hover:bg-green/90 disabled:opacity-40 sm:px-4">Copy quote</SwapButton>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
            className="rounded-lg border border-green/30 px-3 py-2 text-center text-sm font-semibold text-green hover:bg-green-soft sm:px-4">WhatsApp</a>
          <button onClick={() => window.print()} aria-label="Print or save the quote as PDF" className="rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft sm:px-4">
            <span className="sm:hidden">Save PDF</span><span className="hidden sm:inline">Print or save as PDF</span>
          </button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">Every line is something the client settled, in their words. You add the prices; the terms are written in from their answers.</p>

      {open > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-dashed border-ochre/60 bg-ochre-soft/60 px-4 py-3 text-sm">
          <p className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <span className="font-semibold">{open} {open === 1 ? 'decision is' : 'decisions are'} still open</span> ({openLabels.join(', ')}).
            You can price the work now; those terms read “{TBC}” and the quote is marked as a draft.
          </p>
          <button onClick={onAsk} className="shrink-0 rounded-lg bg-green px-3.5 py-2 font-semibold text-bone hover:bg-green/90">Ask about them</button>
        </div>
      )}

      {changes.length > 0 && <Changes changes={changes} currency={currency} onChange={onChange} />}

      <section className="mt-6" aria-labelledby="q-lines">
        <h4 id="q-lines" className="sr-only">Line items</h4>
        {lines.length === 0 && <p className="rounded-lg border border-dashed border-pen/50 px-4 py-3 text-sm text-pen-deep">Nothing is settled about the work itself yet, so there is nothing to price. Ask the client first.</p>}
        <ol className="grid gap-2">
          {lines.map((l, i) => (
            <li key={l.key} className="rounded-lg border border-line bg-paper px-4 py-3">
              <div className="flex items-start gap-3">
                <span className="mt-1.5 w-5 shrink-0 text-sm text-muted tabular">{i + 1}.</span>
                <div className="min-w-0 flex-1">
                  <textarea rows={1} value={l.text} aria-label={`Line ${i + 1}`} spellCheck={false}
                    onChange={(e) => (l.key.startsWith('x-')
                      ? setQ((x) => ({ ...x, extra: x.extra.map((ex) => (ex.key === l.key ? { ...ex, text: e.target.value } : ex)) }))
                      : set('text', l.key, e.target.value))}
                    className="field-sizing-content block w-full resize-none rounded bg-transparent px-1 py-0.5 font-medium leading-6 hover:bg-bone/60 focus:bg-white focus:outline-none" />
                  {l.mine
                    ? <p className="px-1 text-xs text-ochre">Added by you: not in the client’s words</p>
                    : l.sources.slice(0, 2).map((s, j) => <p key={j} className="px-1 font-mono text-xs text-muted">{from(s)}</p>)}
                </div>
                <button type="button" onClick={() => remove(l)} aria-label={`Remove line ${i + 1}`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-pen-soft hover:text-pen-deep">×</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-8 text-sm">
                <span className="flex items-center gap-1.5">
                  <input inputMode="numeric" aria-label={`How many, line ${i + 1}`} value={l.qty} onChange={(e) => setQty(l, e.target.value)} className={`${field} w-14 text-right tabular`} />
                  <span className="text-muted">{l.unit ? `${l.unit}${l.qty === 1 ? '' : 's'}` : '×'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-muted">at</span>
                  <span className="text-muted">{currency}</span>
                  <input inputMode="numeric" aria-label={`Price ${l.unit ? `per ${l.unit}` : 'each'}, line ${i + 1}`} value={l.rate || ''} placeholder="price" onChange={(e) => setRate(l, e.target.value)}
                    className={`${field} w-28 text-right tabular placeholder:text-pen-deep/70`} />
                </span>
                <span className="ml-auto font-semibold tabular">{l.amount ? money(l.amount, currency) : <span className="font-normal text-pen-deep">no price yet</span>}</span>
              </div>
            </li>
          ))}
        </ol>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
          <label htmlFor="q-add-line" className="sr-only">Add a line of your own</label>
          <input id="q-add-line" value={draft.text} onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))} placeholder="Add a line of your own"
            className="min-w-0 flex-1 rounded-lg border border-dashed border-green/30 bg-transparent px-3 py-2 focus:border-green focus:bg-paper focus:outline-none" />
          <label htmlFor="q-add-rate" className="sr-only">Its price</label>
          <input id="q-add-rate" inputMode="numeric" value={draft.rate} onChange={(e) => setDraft((d) => ({ ...d, rate: e.target.value }))} placeholder={`${currency} price`}
            className="w-28 rounded-lg border border-dashed border-green/30 bg-transparent px-3 py-2 text-right focus:border-green focus:bg-paper focus:outline-none" />
          <button className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">Add</button>
        </form>
      </section>

      <section className="mt-6 rounded-xl border border-green/20 bg-paper p-5" aria-labelledby="q-total">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h4 id="q-total" className="font-display text-xl text-green">Total</h4>
          <span className="font-display text-3xl text-green tabular">{money(sums.total, currency)}</span>
        </div>
        <Budget sums={sums} budget={budget} budgetText={budgetText} currency={currency} />
        {sums.unpriced > 0 && lines.length > 0 && <p className="mt-1 text-sm text-pen-deep">{sums.unpriced} {sums.unpriced === 1 ? 'line has' : 'lines have'} no price yet.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><span className="text-muted">Currency</span>
            <select value={currency} onChange={(e) => setQ((x) => ({ ...x, currency: e.target.value }))} className={field}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="flex items-center gap-2"><span className="text-muted">Advance</span>
            <input inputMode="numeric" value={q.advance} onChange={(e) => setQ((x) => ({ ...x, advance: Math.min(100, num(e.target.value)) }))} className={`${field} w-14 text-right tabular`} />
            <span className="text-muted">%{sums.advance ? ` = ${money(sums.advance, currency)}` : ''}</span></label>
          <label className="flex items-center gap-2"><span className="text-muted">Valid for</span>
            <input inputMode="numeric" value={q.days} onChange={(e) => setQ((x) => ({ ...x, days: Math.min(365, Math.max(1, num(e.target.value))) }))} className={`${field} w-14 text-right tabular`} />
            <span className="text-muted">days</span></label>
        </div>
        <p className="mt-3 text-xs text-muted">Your prices for each kind of line are remembered in this browser, for the next quote. Nothing is sent to a server.</p>
      </section>

      <section className="mt-8" aria-labelledby="q-terms">
        <h4 id="q-terms" className="font-display text-xl text-green">Terms, as the client agreed them</h4>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {terms.map((t) => (
            <li key={t.decision} className="grid gap-x-4 py-3 sm:grid-cols-[11rem_1fr]">
              <span className="font-semibold">{t.label}</span>
              <span>
                {t.open ? <span className="font-mono text-pen-deep">{TBC}</span> : t.value}
                {!t.open && t.mine && <span className="block text-xs text-ochre">Added by you: not in the client’s words</span>}
                {!t.open && t.sources.slice(0, 1).map((s, j) => <span key={j} className="block font-mono text-xs text-muted">{from(s)}</span>)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-labelledby="q-msg">
        <h4 id="q-msg" className="font-semibold">The quote as a message</h4>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-line bg-paper p-4 font-sans text-sm leading-relaxed">{text}</pre>
      </section>
    </div>
  )
}

// How the total sits against what the client said they would spend.
function Budget({ sums, budget, budgetText, currency }) {
  if (!budgetText) return <p className="mt-1 text-sm text-muted">The client has not settled a budget yet.</p>
  if (!budget) return <p className="mt-1 text-sm text-muted">The client’s budget: “{budgetText}”.</p>
  if (budget.currency !== currency) return <p className="mt-1 text-sm text-muted">The client’s budget is in {budget.currency}: {money(budget.amount, budget.currency)}.</p>
  if (sums.vs === null) return <p className="mt-1 text-sm text-muted">The client’s budget: {money(budget.amount, currency)}{budget.cap ? ' at most' : ''}.</p>
  if (sums.vs <= 0) return <p className="mt-1 text-sm font-semibold text-green">{sums.vs ? `${money(-sums.vs, currency)} under` : 'Exactly'} the client’s budget of {money(budget.amount, currency)}{budget.cap ? ' at most' : ''}.</p>
  return (
    <p className="mt-1 text-sm font-semibold text-pen-deep">
      {money(sums.vs, currency)} over the client’s budget of {money(budget.amount, currency)}{budget.cap ? ' at most' : ''}.
      <span className="font-normal"> Talk to the client before sending, or take something out.</span>
    </p>
  )
}

// The quote as a document to hand over: only shown when printing (or saving as PDF) from the Quote tab.
export function PrintQuote({ on, title, label, quote, q, open, name }) {
  const { lines, terms, sums, currency } = quote
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))
  return (
    <article className={on ? 'print-doc' : 'print-off'} aria-hidden="true">
      <header className="flex items-start justify-between gap-6 border-b-2 border-green pb-3">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted"><img src="/favicon.svg" alt="" className="h-5 w-5" />Quote · {label}{name.trim() ? ` · from ${name.trim()}` : ''}</p>
          <h1 className="font-display text-3xl text-green">{title}</h1>
        </div>
        <div className="text-right text-sm">
          <p>{today} · valid for {q.days} days</p>
          <p className={`mt-1 inline-block border-2 px-2 py-0.5 font-mono font-medium ${open ? 'border-pen text-pen-deep' : 'border-green text-green'}`}>
            {open ? `Draft: ${open} to be confirmed` : 'Ready'}
          </p>
        </div>
      </header>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead><tr className="border-b border-ink text-left"><th className="py-1.5 pr-2">#</th><th className="py-1.5">Item</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Price</th><th className="py-1.5 text-right">Amount</th></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.key} className="border-b border-line align-top">
              <td className="py-2 pr-2 text-muted">{i + 1}</td>
              <td className="py-2 pr-4">
                <span className="font-medium">{l.text}</span>
                {l.mine ? <span className="block text-xs text-muted">Added by the freelancer</span>
                  : l.sources.slice(0, 1).map((s, j) => <span key={j} className="block font-mono text-xs text-muted">{from(s)}</span>)}
              </td>
              <td className="py-2 text-right tabular">{l.qty}</td>
              <td className="py-2 text-right tabular">{l.rate ? money(l.rate, currency) : '—'}</td>
              <td className="py-2 text-right font-medium tabular">{l.amount ? money(l.amount, currency) : 'to follow'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={4} className="pt-3 text-right font-semibold">Total</td><td className="pt-3 text-right font-display text-lg text-green tabular">{money(sums.total, currency)}</td></tr>
          {sums.advance > 0 && <tr><td colSpan={4} className="text-right text-muted">Advance before work starts ({q.advance}%)</td><td className="text-right tabular">{money(sums.advance, currency)}</td></tr>}
        </tfoot>
      </table>
      <section className="mt-5">
        <h2 className="font-display text-lg text-green">Terms</h2>
        <table className="mt-1 w-full border-collapse text-sm">
          <tbody>
            {terms.map((t) => (
              <tr key={t.decision} className="border-b border-line align-top">
                <th className="w-44 py-1.5 pr-4 text-left font-semibold">{t.label}</th>
                <td className="py-1.5">{t.open ? <span className="font-mono text-pen-deep">{TBC}</span> : t.value}
                  {!t.open && t.mine && <span className="block text-xs text-muted">Added by the freelancer</span>}
                  {!t.open && t.sources.slice(0, 1).map((s, j) => <span key={j} className="block font-mono text-xs text-muted">{from(s)}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="mt-8 grid grid-cols-2 gap-10 text-sm" aria-label="Sign-off">
        {['Accepted by the client', 'Issued by'].map((who) => (
          <div key={who}>
            <p className="font-semibold">{who}{who === 'Issued by' && name.trim() ? ` ${name.trim()}` : ''}</p>
            <p className="mt-8 border-b border-ink" />
            <p className="mt-1 flex justify-between text-xs text-muted"><span>Name and signature</span><span>Date</span></p>
          </div>
        ))}
      </section>
      <p className="mt-6 text-xs text-muted">Drafted with ScopeLock. Every item and term above is taken from the client’s own messages, apart from lines marked as added by the freelancer; the prices are the freelancer’s.</p>
    </article>
  )
}

// The scope change radar: each answer the client changed after agreeing it, newest first, with what it does to this
// quote. The change is already in the brief; the freelancer accepts it or keeps the earlier answer.
function Changes({ changes, currency, onChange }) {
  const pending = changes.filter((c) => c.call === 'pending').length
  const signed = (n) => `${n > 0 ? '+' : '−'}${money(Math.abs(n), currency)}`
  return (
    <section className="mt-6 rounded-xl border-2 border-pen/40 bg-paper px-4 py-4" aria-labelledby="q-changes">
      <h4 id="q-changes" className="font-display text-xl text-green">Changes the client asked for</h4>
      <p className="mt-1 text-sm text-muted">
        {pending ? `${pending} to look at. ` : ''}Each change is already in the brief and this quote. Keep the earlier answer if you have not agreed to it.
      </p>
      <ol className="mt-3 grid gap-3">
        {[...changes].reverse().map((c) => {
          const e = c.effect
          const effects = [
            ...(e.added.length === 1 && e.removed.length === 1 ? [`Changes the line “${e.removed[0]}” to “${e.added[0]}”`]
              : [...e.added.map((t) => `Adds “${t}”`), ...e.removed.map((t) => `Removes “${t}”`)]),
            ...(e.terms ? [`${e.terms.label}: ${e.terms.from} → ${e.terms.to}`] : []),
            ...(e.delta ? [`Total ${signed(e.delta)}`] : []),
          ]
          return (
            <li key={c.id} className={`rounded-lg border border-line px-3 py-2.5 ${c.call === 'replaced' ? 'opacity-60' : 'bg-bone/40'}`}>
              <p className="text-sm"><span className="font-semibold">{c.label}</span> <span className="text-muted">· reply {c.round}{c.via !== 'reply' ? ` (${c.via})` : ''}</span></p>
              <p className="mt-0.5"><Was>{c.before}</Was> → {c.after ? <span className="font-medium">{c.after}</span> : <><span className="font-mono text-pen-deep">{TBC}</span> <span className="text-sm text-muted">(the client was vague)</span></>}</p>
              {c.quote && <p className="mt-0.5 font-mono text-xs text-muted">Client’s words: “{c.quote}”</p>}
              <p className="mt-1 text-sm">{effects.length ? effects.join(' · ') : 'No effect on the lines or the price.'}
                {e.delta === 0 && (e.added.length > 0 || e.removed.length > 0) && <span className="text-muted"> Price the lines to see the difference.</span>}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {c.call === 'replaced' && <span className="text-muted">Changed again in a later reply</span>}
                {c.call === 'pending' && <>
                  <button type="button" onClick={() => onChange(c, 'accepted')} className="rounded-lg bg-green px-3 py-1.5 font-semibold text-bone hover:bg-green/90">Accept the change</button>
                  <button type="button" onClick={() => onChange(c, 'kept')} className="rounded-lg border border-green/30 px-3 py-1.5 font-semibold text-green hover:bg-green-soft">Keep the earlier answer</button>
                </>}
                {c.call === 'accepted' && <><span className="font-semibold text-green">Accepted</span>
                  <button type="button" onClick={() => onChange(c, 'kept')} className="text-muted underline underline-offset-2 hover:text-ink">Keep the earlier answer instead</button></>}
                {c.call === 'kept' && <><span className="font-semibold">You kept the earlier answer</span>
                  <button type="button" onClick={() => onChange(c, 'accepted')} className="text-muted underline underline-offset-2 hover:text-ink">Accept the change after all</button></>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

