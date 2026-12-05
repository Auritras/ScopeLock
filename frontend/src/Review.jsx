import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Header } from './Header.jsx'
import { STATUS, copyText, download } from './lib.js'

const TBC = 'To be confirmed'
const TABS = [['points', 'Points'], ['brief', 'Brief'], ['questions', 'Questions']]

export default function Review({ text, data, onNew }) {
  const [tab, setTab] = useState('points')
  const [lit, setLit] = useState(null) // the point whose quote is lit up
  const [toast, setToast] = useState(null) // { msg, undo? }
  const timer = useRef(null)
  // The brief is editable; a field the user fills in counts as decided.
  const [fields, setFields] = useState(() => data.brief.map((b) => ({ ...b, value: b.value === TBC ? '' : b.value })))
  const [checklist, setChecklist] = useState(data.checklist)
  const [asked, setAsked] = useState(() => new Set(data.questions.map((_, i) => i)))
  const needed = fields.filter((f) => f.decision !== 'other')
  const decided = needed.filter((f) => f.value.trim()).length

  const say = (msg, undo) => {
    clearTimeout(timer.current)
    setToast({ msg, undo })
    timer.current = setTimeout(() => setToast(null), undo ? 5000 : 2400)
  }

  useEffect(() => {
    const key = (e) => {
      if (e.target.closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return
      const i = ['1', '2', '3'].indexOf(e.key)
      if (i !== -1) setTab(TABS[i][0])
      if (e.key.toLowerCase() === 'n') onNew()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onNew])

  const message = useMemo(() => {
    const qs = data.questions.filter((_, i) => asked.has(i))
    return qs.length
      ? `Hi! Before I start, a few quick questions so I build exactly what you need:\n\n${qs.map((q, i) => `${i + 1}. ${q.text}`).join('\n')}\n\nThanks!`
      : ''
  }, [data.questions, asked])

  const markdown = () => [
    `# Project brief: ${data.project_label}`,
    `Drafted with ScopeLock from the client's request. "${TBC}" means the client has not said yet.`,
    ...fields.map((f) => `\n## ${f.label}\n${f.value.trim() || TBC}`),
    checklist.length ? `\n## Deliverables checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}` : '',
    message ? `\n## Questions for the client\n${data.questions.filter((_, i) => asked.has(i)).map((q, i) => `${i + 1}. ${q.text}`).join('\n')}` : '',
    `\n## The client's request\n${text.split('\n').map((l) => `> ${l}`).join('\n')}`,
  ].join('\n')

  return (
    <div className="min-h-screen">
      <Header>
        <Ready decided={decided} needed={needed.length} />
        <button onClick={onNew} className="rounded-lg border border-green/30 px-3.5 py-2 text-sm font-semibold text-green hover:bg-green-soft">
          New request
        </button>
      </Header>

      <main className="mx-auto grid max-w-6xl gap-8 px-5 pb-24 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="req-title" className="lg:sticky lg:top-6 lg:self-start">
          <h2 id="req-title" className="font-display text-2xl text-green">The request</h2>
          <p className="mt-1 text-sm text-muted">{data.project_label} · the client’s own words, marked up</p>
          <RequestSheet text={text} points={data.points} lit={lit} setLit={setLit} />
          <Legend />
          <HowRead ai={data.ai} />
        </section>

        <section aria-label="Review">
          <div role="tablist" aria-label="Review sections" className="flex gap-1 rounded-xl border border-green/15 bg-paper p-1">
            {TABS.map(([k, label], i) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${tab === k ? 'bg-green text-bone' : 'text-green hover:bg-green-soft'}`}>
                {label} <span className="tabular font-normal opacity-75">{k === 'points' ? data.points.length : k === 'questions' ? data.questions.length : `${decided}/${needed.length}`}</span>
                <span className="sr-only"> (key {i + 1})</span>
              </button>
            ))}
          </div>
          <div className="mt-6">
            {tab === 'points' && <Points points={data.points} lit={lit} setLit={setLit} />}
            {tab === 'brief' && (
              <Brief fields={fields} setFields={setFields} checklist={checklist} setChecklist={setChecklist} open={needed.length - decided} say={say}
                onCopy={async () => say((await copyText(markdown())) ? 'Brief copied' : 'Copy failed: select the text and copy it')}
                onDownload={() => { download('brief.md', markdown()); say('Brief downloaded') }} />
            )}
            {tab === 'questions' && (
              <Questions questions={data.questions} asked={asked} setAsked={setAsked} message={message}
                onCopy={async () => say((await copyText(message)) ? 'Questions copied: paste them into WhatsApp or email' : 'Copy failed: select the text and copy it')} />
            )}
          </div>
          <p className="mt-10 text-sm text-muted">
            Keys: <kbd className="font-mono">1</kbd> <kbd className="font-mono">2</kbd> <kbd className="font-mono">3</kbd> switch sections ·{' '}
            <kbd className="font-mono">N</kbd> new request
          </p>
        </section>
      </main>
      {toast && (
        <div role="status" className="toast-in fixed bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-green px-4 py-2.5 text-sm font-semibold text-bone shadow-lg">
          {toast.msg}
          {toast.undo && <button onClick={() => { toast.undo(); setToast(null) }} className="rounded bg-bone px-2.5 py-1 text-green">Undo</button>}
        </div>
      )}
    </div>
  )
}

// "Ready: 3 of 10 decided", counting up when the review arrives and as fields are filled in.
function Ready({ decided, needed }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (shown === decided) return
    const t = setTimeout(() => setShown((s) => s + (decided > s ? 1 : -1)), 90)
    return () => clearTimeout(t)
  }, [shown, decided])
  return (
    <div className="hidden items-center gap-3 sm:flex" aria-label={`Ready to start: ${decided} of ${needed} decisions made`}>
      <div className="flex gap-1" aria-hidden="true">
        {Array.from({ length: needed }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full transition-colors duration-300 ${i < shown ? 'bg-green' : 'border border-pen bg-transparent'}`} />
        ))}
      </div>
      <span className="tabular text-sm font-semibold text-green">{shown} of {needed} decided</span>
    </div>
  )
}

// The request with its marks: confirmed phrases underlined in green, vague or open phrases circled in red pen.
function RequestSheet({ text, points, lit, setLit }) {
  const marks = points.filter((p) => p.start >= 0 && p.status !== 'missing').sort((a, b) => a.start - b.start || b.end - a.end)
  const pieces = []
  let at = 0
  let order = 0
  for (const p of marks) {
    if (p.start < at) continue // overlapping marks: the first one wins
    if (p.start > at) pieces.push(text.slice(at, p.start))
    const delay = { '--d': `${0.25 + order++ * 0.22}s` }
    const common = {
      style: delay, onMouseEnter: () => setLit(p.id), onMouseLeave: () => setLit(null),
      className: `${lit === p.id ? 'lit ' : ''}cursor-help`,
    }
    pieces.push(p.status === 'confirmed'
      ? <mark key={p.id} {...common} className={`${common.className} conf-mark bg-transparent text-inherit`}>{text.slice(p.start, p.end)}</mark>
      : (
        <span key={p.id} {...common} className={`${common.className} pen-circle`}>{text.slice(p.start, p.end)}</span>
      ))
    at = p.end
  }
  pieces.push(text.slice(at))
  const sheet = useRef(null)
  const loops = usePenLoops(sheet, text, points)
  return (
    <div ref={sheet} className="sheet relative mt-4 rounded-xl border border-line py-[7px] pl-14 pr-5 font-mono text-[16px] leading-8 whitespace-pre-wrap break-words">
      {pieces}
      <svg className="pen-loops" aria-hidden="true">
        {loops.map((l, i) => <path key={i} d={l.d} pathLength="100" style={{ '--d': l.delay }} />)}
      </svg>
    </div>
  )
}

// Red-pen loops drawn from each circled phrase's real size, one loop per line it covers,
// so a long phrase gets rounded ends with room to spare instead of a stretched ellipse.
function usePenLoops(sheet, text, points) {
  const [loops, setLoops] = useState([])
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      const ox = box.left + el.clientLeft, oy = box.top + el.clientTop
      const next = []
      for (const span of el.querySelectorAll('.pen-circle')) {
        const delay = span.style.getPropertyValue('--d')
        // One loop per line: merge the pieces on each line, and skip a lone space left hanging at a line end.
        const lines = new Map()
        for (const r of span.getClientRects()) {
          if (r.width < 12) continue
          const key = Math.round(r.top)
          const l = lines.get(key)
          lines.set(key, l ? { left: Math.min(l.left, r.left), right: Math.max(l.right, r.right), top: r.top, height: r.height }
            : { left: r.left, right: r.right, top: r.top, height: r.height })
        }
        for (const r of lines.values()) next.push({ d: loop(r.left - ox, r.top - oy, r.right - r.left, r.height), delay })
      }
      setLoops(next)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [sheet, text, points])
  return loops
}

// A hand-drawn loop around a box: rounded ends, a slight tilt, and an overshoot where the pen meets its start.
function loop(x, y, w, h) {
  const px = 7, py = 5
  const L = x - px, R = x + w + px, T = y - py, B = y + h + py
  const r = (B - T) / 2, k = r * 0.55, M = (T + B) / 2
  const f = (n) => n.toFixed(1)
  return [
    `M ${f(L + r + 4)} ${f(T + 1)}`,
    `L ${f(R - r)} ${f(T - 1)}`,
    `C ${f(R - r + k)} ${f(T - 1)}, ${f(R)} ${f(M - k)}, ${f(R)} ${f(M)}`,
    `C ${f(R)} ${f(M + k)}, ${f(R - r + k)} ${f(B)}, ${f(R - r)} ${f(B)}`,
    `L ${f(L + r)} ${f(B + 1)}`,
    `C ${f(L + r - k)} ${f(B + 1)}, ${f(L)} ${f(M + k)}, ${f(L)} ${f(M)}`,
    `C ${f(L)} ${f(M - k)}, ${f(L + r - k)} ${f(T + 2)}, ${f(L + r + 16)} ${f(T + 3)}`,
  ].join(' ')
}

function Legend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      <li><span className="mr-1.5 inline-block h-0.5 w-5 align-middle bg-green" />Confirmed</li>
      <li><span className="mr-1.5 inline-block h-3 w-5 rounded-full border-2 align-middle border-pen" />Unclear</li>
      <li>Missing items are listed in the review</li>
    </ul>
  )
}

function HowRead({ ai }) {
  return (
    <details className="mt-6 rounded-lg border border-green/15 bg-paper/60 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-green">How this was read</summary>
      <ul className="mt-3 grid gap-1.5 text-muted">
        <li>Code checks found the project type, vague words and the decisions this kind of project needs.</li>
        {ai.used
          ? <li>{ai.provider} ({ai.model}) proposed {ai.proposed} points; {ai.dropped} {ai.dropped === 1 ? 'was' : 'were'} dropped because the quote was not in the request.</li>
          : <li>{ai.note}</li>}
        <li>{ai.masked ? `${ai.masked} contact ${ai.masked === 1 ? 'detail was' : 'details were'} hidden before the AI read the text.` : 'No emails or phone numbers were found to hide.'}</li>
        <li>The brief is built from confirmed points only. Nothing was stored.</li>
      </ul>
    </details>
  )
}

function Chip({ status }) {
  const s = STATUS[status]
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${s.bg} ${s.text}`}><span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />{s.label}</span>
}

function Points({ points, lit, setLit }) {
  const groups = ['missing', 'unclear', 'confirmed'].map((s) => [s, points.filter((p) => p.status === s)])
  return (
    <div className="grid gap-8">
      <p className="text-muted">
        {groups.map(([s, ps]) => `${ps.length} ${STATUS[s].label.toLowerCase()}`).join(', ')}. Point at or tap an item to light up the words it comes from.
      </p>
      {groups.map(([s, ps]) => ps.length > 0 && (
        <section key={s} aria-label={STATUS[s].label}>
          <h3 className={`font-display text-xl ${STATUS[s].text}`}>{STATUS[s].label}</h3>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {ps.map((p) => (
              <li key={p.id} onMouseEnter={() => setLit(p.id)} onMouseLeave={() => setLit(null)} onClick={() => setLit(lit === p.id ? null : p.id)}
                className={`py-4 transition-colors ${lit === p.id ? 'bg-paper' : ''}`}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Chip status={p.status} />
                  <span className="font-semibold">{p.title}</span>
                </div>
                {p.quote && <p className="mt-1.5 font-mono text-sm text-ink">“{p.quote}”</p>}
                {p.why && <p className="mt-1.5 text-sm text-muted">{p.why}</p>}
                {p.question && p.status !== 'confirmed' && <p className="mt-1.5 text-sm"><span className="font-semibold text-green">Ask: </span>{p.question}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Brief({ fields, setFields, checklist, setChecklist, open, onCopy, onDownload, say }) {
  const [shake, setShake] = useState(0)
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } setShake((n) => n + 1) }, [open])
  const set = (i, value) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, value } : f)))
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <h3 className="font-display text-2xl text-green">Draft brief</h3>
        {open > 0
          ? <span key={shake} className={`stamp ${shake ? 'shake' : ''} inline-block rotate-[-4deg] border-[3px] border-pen px-3 py-1 font-mono text-sm font-medium tracking-wide text-pen-deep`}>{open} to be confirmed</span>
          : <span key="ready" className="stamp inline-block rotate-[-4deg] border-[3px] border-green px-3 py-1 font-mono text-sm font-medium tracking-wide text-green">Ready to start</span>}
        <div className="ml-auto flex gap-2">
          <button onClick={onCopy} className="rounded-lg bg-green px-4 py-2 text-sm font-semibold text-bone hover:bg-green/90">Copy brief</button>
          <button onClick={onDownload} className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">Download .md</button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">Built only from what the client confirmed. Fill in an open field once the client answers, and it counts as decided.</p>
      <div className="mt-6 grid gap-5">
        {fields.map((f, i) => {
          const status = f.value.trim() ? 'confirmed' : f.status === 'unclear' ? 'unclear' : 'missing'
          return (
            <div key={f.decision}>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`f-${f.decision}`} className="font-semibold">{f.label}</label>
                <Chip status={status} />
              </div>
              <textarea id={`f-${f.decision}`} rows={1} value={f.value} placeholder={TBC} onChange={(e) => set(i, e.target.value)}
                className={`mt-1.5 field-sizing-content block min-h-11 w-full resize-none rounded-lg border px-3 py-2 leading-6 focus:outline-none ${
                  f.value.trim() ? 'border-line bg-paper' : 'border-dashed border-pen/50 bg-transparent placeholder:font-mono placeholder:text-pen-deep'}`} />
              {f.sources.length > 0 && <p className="mt-1 font-mono text-xs text-muted">From the request: {f.sources.map((s) => `“${s}”`).join(', ')}</p>}
            </div>
          )
        })}
      </div>
      <Checklist items={checklist} setItems={setChecklist} say={say} />
    </div>
  )
}

function Checklist({ items, setItems, say }) {
  const [draft, setDraft] = useState('')
  return (
    <section className="mt-10" aria-labelledby="cl">
      <h3 id="cl" className="font-display text-xl text-green">Deliverables checklist</h3>
      <ul className="mt-3 grid gap-2">
        {items.length === 0 && <li className="text-sm text-muted">No deliverables are confirmed yet. Add them as the client confirms.</li>}
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-3 rounded-lg border border-line bg-paper px-3 py-2">
            <span aria-hidden="true" className="h-4 w-4 rounded border-2 border-green" />
            <span className="flex-1">{it}</span>
            <button onClick={() => { const before = items; setItems(items.filter((_, j) => j !== i)); say(`Removed “${it}”`, () => setItems(before)) }} className="text-sm font-semibold text-muted hover:text-pen-deep" aria-label={`Remove ${it}`}>Remove</button>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { setItems([...items, draft.trim()]); setDraft('') } }}>
        <label htmlFor="cl-add" className="sr-only">Add a deliverable</label>
        <input id="cl-add" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a deliverable"
          className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 py-2 focus:outline-none" />
        <button className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">Add</button>
      </form>
    </section>
  )
}

function Questions({ questions, asked, setAsked, message, onCopy }) {
  const toggle = (i) => setAsked((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <h3 className="font-display text-2xl text-green">Questions for the client</h3>
        <button onClick={onCopy} disabled={!message} className="ml-auto rounded-lg bg-pen px-4 py-2 text-sm font-semibold text-white shadow-[0_2px_0_#b8261a] disabled:opacity-40">Copy questions</button>
      </div>
      <p className="mt-2 text-sm text-muted">Most important first, one per open decision. Untick any you already know the answer to.</p>
      <ol className="mt-5 grid gap-2">
        {questions.map((q, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-paper px-4 py-3 hover:border-green/40">
              <input type="checkbox" checked={asked.has(i)} onChange={() => toggle(i)} className="mt-1 h-4 w-4 accent-[#0F372B]" />
              <span className="flex-1">
                <span className="font-medium">{q.text}</span>
                <span className="mt-0.5 block text-sm text-muted">About {q.about.length < 40 ? `“${q.about}”` : 'the request'}{q.priority === 'high' ? ' · ask first' : ''}</span>
              </span>
            </label>
          </li>
        ))}
      </ol>
      {message && (
        <section className="mt-8" aria-labelledby="msg">
          <h4 id="msg" className="font-semibold">The message you will send</h4>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-line bg-paper p-4 font-sans leading-relaxed">{message}</pre>
        </section>
      )}
    </div>
  )
}
