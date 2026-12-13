import { useEffect, useState } from 'react'
import { Header } from './Header.jsx'
import data from './reliability.json'
import { download, radioKeys } from './lib.js'

// How often ScopeLock is right, from the scorer's own records (backend/evals, written by `python -m evals.report`).
// Nothing here is typed by hand: every number, miss and false alarm is what the scorer recorded, with its date.

const pct = (a, b) => (b ? Math.round((100 * a) / b) : null)
const fmtDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

// The measures, each as [found, out of], with whether more is better.
const REQUEST_MEASURES = [
  ['missing_caught', 'missing', 'Missing decisions caught', 'The budget, the deadline, what counts as done and the rest, when the client never mentioned them.', true],
  ['false_missing', 'present', 'Shown as missing when the client had said it', 'False alarms: a question the client already answered.', false],
  ['vague_caught', 'vague', 'Vague words flagged', '“Sleek”, “ASAP”, “not too expensive”: words two people picture differently.', true],
  ['type_ok', 'requests', 'Project type read correctly', 'Website, app, logo, video, content, or other.', true],
]
const REPLY_MEASURES = [
  ['reply_settled_ok', 'reply_answered', 'Clear answers settled', 'A reply that answers a question clearly, settled in the client’s words.', true],
  ['reply_wrongly_settled', 'reply_not_answered', 'Settled when it should not have been', 'False alarms: a vague or missing answer treated as agreed.', false],
  ['reply_asked_back', 'reply_unclear', 'Vague answers asked back', '“Soon”, “around 20k”: asked again, quoting the client.', true],
]

function Measure({ t, k, of, label, help, up }) {
  const n = t[k], d = t[of]
  if (!d) return null
  const p = pct(n, d)
  return (
    <div className="flex flex-col">
      <dt className="order-2 mt-1.5 text-sm leading-snug"><span className="font-semibold">{label}</span><br /><span className="text-muted">{help}</span></dt>
      <dd className="order-1">
        <span className={`font-display text-3xl ${up || n === 0 ? 'text-green' : 'text-pen-deep'}`}>{n}</span>
        <span className="ml-1.5 text-muted">of {d}{p !== null && <> ({p}%)</>}</span>
      </dd>
    </div>
  )
}

function Choice({ label, value, options, onChange }) {
  const keys = options.filter((o) => !o.disabled).map((o) => o.key)
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={radioKeys(keys, value, onChange)} className="flex flex-wrap gap-2 text-sm">
      {options.map((o) => (
        <button key={o.key} role="radio" aria-checked={value === o.key} tabIndex={value === o.key ? 0 : -1} disabled={o.disabled}
          onClick={() => onChange(o.key)}
          className={`rounded-full border px-3.5 py-1.5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${value === o.key ? 'border-green bg-green text-bone' : 'border-line bg-paper text-green hover:border-green/40'}`}>
          {o.label}{o.n !== undefined && <span className="ml-1 font-normal opacity-80">{o.n}</span>}
        </button>
      ))}
    </div>
  )
}

// One row per language or project type: how many cases, and each measure with its own sample size.
function Split({ title, head, groups, names }) {
  const rows = Object.keys(names).filter((k) => groups[k]).map((k) => [k, groups[k]])
  const replies = rows.some(([, t]) => t.replies)
  const cell = (t, k, of, up) => {
    if (!t[of]) return <td className="px-3 py-2 text-muted">–</td>
    return <td className={`px-3 py-2 tabular ${!up && t[k] ? 'text-pen-deep' : ''}`}>{t[k]}/{t[of]} <span className="text-muted">({pct(t[k], t[of])}%)</span></td>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="mb-2 text-left font-display text-lg text-green">{title}</caption>
        <thead className="border-b border-line text-muted">
          <tr><th className="px-3 py-2 font-semibold">{head}</th><th className="px-3 py-2 font-semibold">Cases</th>
            <th className="px-3 py-2 font-semibold">Missing caught</th><th className="px-3 py-2 font-semibold">False “missing”</th>
            <th className="px-3 py-2 font-semibold">Vague flagged</th>{replies && <th className="px-3 py-2 font-semibold">Replies settled</th>}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([k, t]) => (
            <tr key={k}>
              <th className="px-3 py-2 font-semibold">{names[k] || k}</th>
              <td className="px-3 py-2 tabular">{t.requests + t.replies}</td>
              {cell(t, 'missing_caught', 'missing', true)}{cell(t, 'false_missing', 'present', false)}
              {cell(t, 'vague_caught', 'vague', true)}{replies && cell(t, 'reply_settled_ok', 'reply_answered', true)}
            </tr>
          ))}
          {Object.entries(names).filter(([k]) => !groups[k]).map(([k, name]) => (
            <tr key={k} className="text-muted"><th className="px-3 py-2 font-normal">{name}</th><td className="px-3 py-2">0</td><td colSpan={replies ? 4 : 3} className="px-3 py-2">No cases yet</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Cases({ cases }) {
  const flagged = cases.filter((c) => c.misses.length || c.false_alarms.length)
  const clean = cases.filter((c) => !c.misses.length && !c.false_alarms.length)
  const Row = ({ c }) => (
    <li className="grid gap-1.5 py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-mono font-semibold text-green">{c.id}</span>
        <span className="text-muted">{c.kind === 'reply' ? 'Reply' : 'Request'} · {data.types[c.type] || c.type} · {data.languages[c.language]}{c.written_by && ` · written by ${c.written_by}`}</span>
      </div>
      <p className="font-mono text-sm">“{c.text}”</p>
      {c.misses.length + c.false_alarms.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {c.misses.map((m, i) => <li key={`m${i}`}><span className="mr-2 rounded bg-ochre-soft px-1.5 py-0.5 text-xs font-semibold text-ochre">Miss</span>{m.detail}</li>)}
          {c.false_alarms.map((m, i) => <li key={`f${i}`}><span className="mr-2 rounded bg-pen-soft px-1.5 py-0.5 text-xs font-semibold text-pen-deep">False alarm</span>{m.detail}</li>)}
        </ul>
      )}
    </li>
  )
  return (
    <div>
      <h3 className="font-display text-xl text-green">Every miss and false alarm <span className="text-base font-normal text-muted">({flagged.length} of {cases.length} cases)</span></h3>
      {flagged.length ? <ul className="mt-2 divide-y divide-line border-y border-line">{flagged.map((c) => <Row key={c.id} c={c} />)}</ul>
        : <p className="mt-2 text-muted">None in this set.</p>}
      {clean.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold text-green">The {clean.length} cases with nothing missed</summary>
          <ul className="mt-2 divide-y divide-line border-y border-line">{clean.map((c) => <Row key={c.id} c={c} />)}</ul>
        </details>
      )}
    </div>
  )
}

function Runs() {
  const runs = [...data.runs].reverse()
  const r = (t, k, of) => (t[of] ? `${t[k]}/${t[of]}` : '–')
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="mb-2 text-left text-muted">Newest first. One line per day, set and reading; a later run the same day replaces that day’s line.</caption>
        <thead className="border-b border-line text-muted">
          <tr>{['Date', 'Set', 'Reading', 'Cases', 'Missing caught', 'False “missing”', 'Vague flagged', 'Quotes not in the text', 'Code at'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {runs.map((x, i) => (
            <tr key={i} className="align-top">
              <td className="whitespace-nowrap px-3 py-2">{fmtDate(x.date)}</td>
              <td className="px-3 py-2">{data.sets[x.set]?.label || x.set}</td>
              <td className="px-3 py-2">{x.mode === 'ai' ? 'With the AI' : 'Code checks only'}</td>
              <td className="px-3 py-2 tabular">{x.totals.requests + (x.totals.replies || 0)}</td>
              <td className="px-3 py-2 tabular">{r(x.totals, 'missing_caught', 'missing')}</td>
              <td className="px-3 py-2 tabular">{r(x.totals, 'false_missing', 'present')}</td>
              <td className="px-3 py-2 tabular">{r(x.totals, 'vague_caught', 'vague')}</td>
              <td className="px-3 py-2 tabular">{(x.totals.bad_quotes || 0) + (x.totals.reply_bad_quotes || 0)}</td>
              <td className="px-3 py-2">{x.commit ? <a className="font-mono text-green underline underline-offset-2" href={`https://github.com/Auritras/ScopeLock/commit/${x.commit}`} target="_blank" rel="noreferrer">{x.commit}</a> : <span className="text-muted">{x.note}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Lab() {
  const ind = data.sets.independent
  const indN = ind.requests + ind.replies
  const modes = Object.keys(data.latest)
  const [mode, setMode] = useState(modes.includes('ai') ? 'ai' : 'code')
  const [set, setSet] = useState(indN ? 'independent' : 'holdout')
  const s = data.latest[mode]?.[set]
  const t = s?.totals
  const n = t ? t.requests + t.replies : 0
  const lastAi = [...data.runs].reverse().find((r) => r.mode === 'ai')
  useEffect(() => { document.title = 'Reliability · ScopeLock' }, [])
  return (
    <>
      <p className="text-sm font-semibold text-pen-deep">Reliability</p>
      <h1 className="mt-2 font-display text-4xl text-green sm:text-5xl">How often ScopeLock is right</h1>
      <p className="mt-4 max-w-[64ch] text-lg leading-relaxed text-muted">
        Client requests and replies, marked by hand with what a careful freelancer would see in them, then run through
        ScopeLock. Every number, miss and false alarm below is what the scorer recorded, with its date: none is typed by hand,
        and every build checks that the code-checks numbers here match the code.
      </p>

      <section aria-labelledby="independent" className="mt-10 rounded-xl border-2 border-dashed border-green/30 bg-paper p-5">
        <h2 id="independent" className="font-display text-xl text-green">Independent cases: {indN < ind.goal ? `${indN} of ${ind.goal}` : `${indN} (the goal was ${ind.goal})`}</h2>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-green-soft" role="progressbar" aria-valuemin={0} aria-valuemax={ind.goal} aria-valuenow={indN} aria-label="Independent cases written so far">
          <div className="h-full rounded-full bg-green" style={{ width: `${Math.min(100, (100 * indN) / ind.goal)}%` }} />
        </div>
        <p className="mt-3 max-w-[70ch] text-sm leading-relaxed">
          {indN
            ? <>Real client requests: public [Hiring] posts, copied word for word. The 13 Dec runs are a blind test; a deadline fix made after seeing them is in the later runs. The marks were drafted by Claude, which helped write ScopeLock, and checked by two team members who did not write its rules, so they are not fully independent of us. {indN < ind.goal && <>{ind.goal - indN} more are being checked. </>}</>
            : <>The cases scored below were written by our own team, who also wrote ScopeLock’s rules, so they are not an independent test. We are collecting {ind.goal} or more requests and replies written by people who have not seen the rules. </>}
          <a href="#/reliability/write" className="font-semibold text-green underline underline-offset-2">Write cases for the independent set</a>
        </p>
      </section>

      <section aria-labelledby="scores" className="mt-12">
        <h2 id="scores" className="font-display text-2xl text-green">Scores</h2>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Choice label="Which cases" value={set} onChange={setSet} options={Object.entries(data.sets).map(([k, v]) => (
            { key: k, label: v.label, n: v.requests + v.replies, disabled: !data.latest[mode]?.[k] || !(v.requests + v.replies) }))} />
          <Choice label="How they were read" value={mode} onChange={setMode} options={[
            { key: 'ai', label: 'With the AI', disabled: !modes.includes('ai') },
            { key: 'code', label: 'Code checks only' }]} />
        </div>
        {!modes.includes('ai') && lastAi && (
          <p className="mt-3 max-w-[72ch] text-sm text-muted">
            No case-by-case run with the AI is recorded yet. The last run with the AI, on the {data.sets[lastAi.set].label.toLowerCase()} ({fmtDate(lastAi.date)}):{' '}
            {lastAi.totals.missing_caught} of {lastAi.totals.missing} missing decisions caught, {lastAi.totals.false_missing} of {lastAi.totals.present} shown
            as missing when said, {lastAi.totals.vague_caught} of {lastAi.totals.vague} vague words, {lastAi.totals.bad_quotes} quotes not in the text. {lastAi.note}
          </p>
        )}
        {s && n > 0 ? (
          <>
            <p className="mt-5 max-w-[72ch] text-sm leading-relaxed">
              <span className="font-semibold">{data.sets[set].label}:</span> {t.requests} requests{t.replies ? ` and ${t.replies} replies` : ''},
              read {mode === 'ai' ? `with ${s.model}` : 'with the code checks only (no AI)'} on {fmtDate(s.date)}{s.commit && <> at <span className="font-mono">{s.commit}</span></>}. {data.sets[set].about}
              {n < 30 && <> <span className="font-semibold">A small sample:</span> one case can move a score by several points.</>}
            </p>
            <dl className="mt-6 grid gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-2 lg:grid-cols-5">
              {(t.requests ? REQUEST_MEASURES : []).concat(t.replies ? REPLY_MEASURES : []).map(([k, of, label, help, up]) => (
                <Measure key={k} t={t} k={k} of={of} label={label} help={help} up={up} />
              ))}
              <div className="flex flex-col">
                <dt className="order-2 mt-1.5 text-sm leading-snug"><span className="font-semibold">Quotes not in the client’s words</span><br /><span className="text-muted">Must always be 0: every quote is checked in code.</span></dt>
                <dd className="order-1"><span className="font-display text-3xl text-green">{t.bad_quotes + t.reply_bad_quotes}</span></dd>
              </div>
            </dl>
            <div className="mt-10 grid gap-10">
              <Split title="By language" head="Language" groups={s.by_language} names={data.languages} />
              <Split title="By project type" head="Project type" groups={s.by_type} names={data.types} />
              <Cases cases={s.cases} />
            </div>
          </>
        ) : <p className="mt-5 text-muted">No cases in this set yet.</p>}
      </section>

      <section aria-labelledby="runs" className="mt-14">
        <h2 id="runs" className="font-display text-2xl text-green">Dated runs</h2>
        <div className="mt-4"><Runs /></div>
      </section>

      <section aria-labelledby="method" className="mt-14 max-w-[72ch] leading-relaxed">
        <h2 id="method" className="font-display text-2xl text-green">How it is measured</h2>
        <ul className="mt-4 grid list-disc gap-2 pl-5">
          <li><span className="font-semibold">A request</span> is marked with every decision its kind of project needs (for a website: pages, features, look, domain and hosting, deadline, budget, content, what counts as done, rounds of changes), each as said or not mentioned, and with the vague words in it.</li>
          <li><span className="font-semibold">A reply</span> is marked with the decisions that were open when the client replied, each as answered clearly, answered vaguely, or not answered.</li>
          <li><span className="font-semibold">A miss</span> is something the marking says that ScopeLock did not find: a missing decision it did not list, a vague word it did not flag, a clear answer it did not settle. <span className="font-semibold">A false alarm</span> is ScopeLock saying something the marking contradicts: “missing” for a decision the client stated, an answer settled that was vague, a quote that is not in the text.</li>
          <li><span className="font-semibold">Two readings.</span> With the AI, an open-weight model proposes points and code checks every one. With the code checks only, as when the free AI plan is busy, ScopeLock still runs, and finds far fewer vague words: both are shown, so you know what to expect from each.</li>
          {Object.entries(data.sets).map(([k, v]) => <li key={k}><span className="font-semibold">{v.label}</span> ({v.written_by.toLowerCase()}, {v.requests + v.replies} cases): {v.about}</li>)}
          <li><span className="font-semibold">Limits.</span> The cases are written to read like real WhatsApp and email requests, but they are not real clients’ messages. Most are in English; {Object.entries(data.languages).filter(([k]) => !Object.values(data.latest.code || {}).some((x) => x.by_language[k])).map(([, v]) => v).join(' and ') || 'every language has cases'}{Object.entries(data.languages).some(([k]) => !Object.values(data.latest.code || {}).some((x) => x.by_language[k])) ? ' has no cases yet' : ''}. The scorer is in <a className="font-semibold text-green underline underline-offset-2" href="https://github.com/Auritras/ScopeLock/tree/main/backend/evals" target="_blank" rel="noreferrer">backend/evals</a>.</li>
        </ul>
      </section>
    </>
  )
}

// ---------- the case-writing tool ----------

const BLANK_REQ = { text: '', type: 'website', language: 'english', marks: {}, vague: [] }
const BLANK_REP = { reply: '', type: 'website', language: 'english', expect: {} }
const stored = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }

const field = 'w-full rounded-lg border border-line bg-paper px-3 py-2 focus:border-green focus:outline-none'
function Pick({ value, options, onChange, label }) {
  return (
    <label className="grid gap-1 text-sm font-semibold">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} font-normal`}>
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  )
}
function Radios({ name, value, options, onChange }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-1.5">
      {options.map(([k, l]) => (
        <button type="button" key={k} role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={`rounded-full border px-3 py-1 text-sm font-semibold ${value === k ? 'border-green bg-green text-bone' : 'border-line bg-bone text-green hover:border-green/40'}`}>{l}</button>
      ))}
    </div>
  )
}

export function Writer() {
  const [who, setWho] = useState(() => localStorage.getItem('sl_writer') || '')
  const [sure, setSure] = useState(false)
  const [kind, setKind] = useState('request')
  const [req, setReq] = useState(BLANK_REQ)
  const [rep, setRep] = useState(BLANK_REP)
  const [word, setWord] = useState('')
  const [done, setDone] = useState(() => stored('sl_cases', { requests: [], replies: [] }))
  const [error, setError] = useState('')
  useEffect(() => { localStorage.setItem('sl_writer', who) }, [who])
  useEffect(() => { localStorage.setItem('sl_cases', JSON.stringify(done)) }, [done])
  useEffect(() => { document.title = 'Write test cases · ScopeLock' }, [])
  const list = data.checklists[kind === 'request' ? req.type : rep.type]
  const count = done.requests.length + done.replies.length
  const [today] = useState(() => new Date().toLocaleDateString('en-CA'))   // YYYY-MM-DD, in the writer's own time zone

  const addVague = (w) => {
    const v = w.trim()
    if (!v) return
    if (!req.text.toLowerCase().includes(v.toLowerCase())) return setError(`“${v}” is not in the request. Copy the words exactly as the client wrote them.`)
    if (!req.vague.some((x) => x.toLowerCase() === v.toLowerCase())) setReq({ ...req, vague: [...req.vague, v] })
    setWord(''); setError('')
  }
  const save = (e) => {
    e.preventDefault()
    if (!who.trim()) return setError('Add your name or initials, so the cases can be credited and checked.')
    if (!sure) return setError('Tick the box above to confirm you have not seen ScopeLock’s rules or run these cases through it.')
    if (kind === 'request') {
      if (req.text.trim().length < 8) return setError('Write the client’s request first.')
      const unmarked = list.filter(([d]) => !req.marks[d])
      if (unmarked.length) return setError(`Mark every decision: ${unmarked.map(([, l]) => l).join(', ')}.`)
      const c = { text: req.text.trim(), type: req.type, language: req.language, written_by: who.trim(), written_on: today,
        present: list.filter(([d]) => req.marks[d] === 'present').map(([d]) => d), missing: list.filter(([d]) => req.marks[d] === 'missing').map(([d]) => d), vague: req.vague }
      setDone({ ...done, requests: [...done.requests, c] })
      setReq({ ...BLANK_REQ, type: req.type, language: req.language })
    } else {
      if (rep.reply.trim().length < 2) return setError('Write the client’s reply first.')
      if (!Object.keys(rep.expect).length) return setError('Tick at least one question the client was replying to, and mark how they answered it.')
      setDone({ ...done, replies: [...done.replies, { reply: rep.reply.trim(), type: rep.type, language: rep.language, written_by: who.trim(), written_on: today, expect: rep.expect }] })
      setRep({ ...BLANK_REP, type: rep.type, language: rep.language })
    }
    setError('')
  }
  const remove = (k, i) => setDone({ ...done, [k]: done[k].filter((_, j) => j !== i) })
  const file = () => download(`scopelock-cases-${who.trim().replace(/\W+/g, '-').toLowerCase() || 'writer'}-${today}.json`, JSON.stringify(done, null, 1))


  return (
    <>
      <p className="text-sm font-semibold text-pen-deep">Reliability · independent set</p>
      <h1 className="mt-2 font-display text-4xl text-green">Write test cases</h1>
      <div className="mt-4 max-w-[68ch] space-y-3 leading-relaxed text-muted">
        <p>Write client messages the way real clients send them on WhatsApp or email, then mark what a careful freelancer would see in each. ScopeLock is scored on your marking, so mark what the text says, not what ScopeLock might find.</p>
        <p><span className="font-semibold text-ink">To keep the test independent:</span> don’t read ScopeLock’s rules or code, and don’t run your cases through ScopeLock before you send them. Nothing here runs ScopeLock. Your cases are kept in this browser until you download the file and send it to the team.</p>
      </div>

      <div className="mt-8 grid max-w-2xl gap-4 rounded-xl border border-line bg-paper/60 p-5">
        <label className="grid gap-1 text-sm font-semibold">Your name or initials
          <input value={who} onChange={(e) => setWho(e.target.value)} className={`${field} font-normal`} autoComplete="name" />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 accent-[var(--color-green)]" />
          I did not write ScopeLock’s rules, and I have not run these cases through ScopeLock.
        </label>
      </div>

      <form onSubmit={save} className="mt-8 max-w-3xl">
        <Choice label="What to write" value={kind} onChange={(k) => { setKind(k); setError('') }} options={[{ key: 'request', label: 'A client’s request' }, { key: 'reply', label: 'A client’s reply' }]} />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Pick label="Kind of project" value={kind === 'request' ? req.type : rep.type} options={data.types}
            onChange={(v) => (kind === 'request' ? setReq({ ...req, type: v, marks: {} }) : setRep({ ...rep, type: v, expect: {} }))} />
          <Pick label="Language" value={kind === 'request' ? req.language : rep.language} options={data.languages}
            onChange={(v) => (kind === 'request' ? setReq({ ...req, language: v }) : setRep({ ...rep, language: v }))} />
        </div>

        {kind === 'request' ? (
          <>
            <label className="mt-5 grid gap-1 text-sm font-semibold">The client’s request, as they would send it
              <textarea id="case-text" value={req.text} onChange={(e) => setReq({ ...req, text: e.target.value })} rows={5} spellCheck={false}
                placeholder="Hi, need a website for my yoga studio…" className={`${field} font-mono font-normal`} />
            </label>
            <fieldset className="mt-6">
              <legend className="font-display text-lg text-green">Does the request say each of these?</legend>
              <p className="text-sm text-muted">“Said” means it gives an answer, even a vague one. “Not mentioned” means a freelancer would have to ask.</p>
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {list.map(([d, label, q]) => (
                  <li key={d} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span><span className="font-semibold">{label}</span><br /><span className="text-xs text-muted">{q}</span></span>
                    <Radios name={label} value={req.marks[d]} onChange={(v) => setReq({ ...req, marks: { ...req.marks, [d]: v } })}
                      options={[['present', 'Said'], ['missing', 'Not mentioned']]} />
                  </li>
                ))}
              </ul>
            </fieldset>
            <fieldset className="mt-6">
              <legend className="font-display text-lg text-green">Vague words</legend>
              <p className="text-sm text-muted">Words two people would picture differently (“modern”, “ASAP”, “affordable”), copied exactly. Select them in the request and press Add, or type them.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addVague(word) } }}
                  aria-label="A vague word or phrase" className={`${field} max-w-xs`} />
                <button type="button" onClick={() => {
                  const t = document.getElementById('case-text')
                  addVague(word || t.value.slice(t.selectionStart, t.selectionEnd))
                }} className="rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft">Add</button>
              </div>
              {req.vague.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {req.vague.map((v) => (
                    <li key={v} className="flex items-center gap-1.5 rounded-full border border-pen/40 bg-pen-soft/50 px-3 py-1 text-sm">“{v}”
                      <button type="button" aria-label={`Remove ${v}`} onClick={() => setReq({ ...req, vague: req.vague.filter((x) => x !== v) })} className="font-semibold text-pen-deep">×</button>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          </>
        ) : (
          <>
            <label className="mt-5 grid gap-1 text-sm font-semibold">The client’s reply to the freelancer’s questions
              <textarea value={rep.reply} onChange={(e) => setRep({ ...rep, reply: e.target.value })} rows={4} spellCheck={false}
                placeholder="Budget is around 15k. Need it before Diwali…" className={`${field} font-mono font-normal`} />
            </label>
            <fieldset className="mt-6">
              <legend className="font-display text-lg text-green">Which questions was the client replying to, and how did they answer?</legend>
              <p className="text-sm text-muted">Tick the questions the freelancer had asked. “Clearly” means you could quote on it; “vaguely” means you would have to ask again.</p>
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {list.map(([d, label, q]) => (
                  <li key={d} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <label className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1" checked={d in rep.expect} onChange={(e) => {
                        const x = { ...rep.expect }
                        if (e.target.checked) x[d] = 'open'
                        else delete x[d]
                        setRep({ ...rep, expect: x })
                      }} />
                      <span><span className="font-semibold">{label}</span><br /><span className="text-xs text-muted">{q}</span></span>
                    </label>
                    {d in rep.expect && <Radios name={label} value={rep.expect[d]} onChange={(v) => setRep({ ...rep, expect: { ...rep.expect, [d]: v } })}
                      options={[['answered', 'Clearly'], ['unclear', 'Vaguely'], ['open', 'Not answered']]} />}
                  </li>
                ))}
              </ul>
            </fieldset>
          </>
        )}
        {error && <p role="alert" className="mt-4 font-medium text-pen-deep">{error}</p>}
        <button className="mt-5 rounded-lg bg-pen px-5 py-2.5 font-semibold text-bone hover:bg-pen-deep">Add this case</button>
      </form>

      <section aria-labelledby="yours" className="mt-12 max-w-3xl">
        <h2 id="yours" className="font-display text-2xl text-green">Your cases: {count}</h2>
        {count === 0 ? <p className="mt-2 text-muted">None yet. They stay in this browser until you download them.</p> : (
          <>
            <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
              {done.requests.map((c, i) => (
                <li key={`q${i}`} className="flex items-start justify-between gap-3 py-2.5">
                  <span><span className="font-semibold">Request</span> · {data.types[c.type]} · {data.languages[c.language]}<br /><span className="font-mono">“{c.text.slice(0, 120)}{c.text.length > 120 ? '…' : ''}”</span></span>
                  <button onClick={() => remove('requests', i)} className="shrink-0 font-semibold text-muted hover:text-pen-deep">Remove</button>
                </li>
              ))}
              {done.replies.map((c, i) => (
                <li key={`r${i}`} className="flex items-start justify-between gap-3 py-2.5">
                  <span><span className="font-semibold">Reply</span> · {data.types[c.type]} · {data.languages[c.language]}<br /><span className="font-mono">“{c.reply.slice(0, 120)}{c.reply.length > 120 ? '…' : ''}”</span></span>
                  <button onClick={() => remove('replies', i)} className="shrink-0 font-semibold text-muted hover:text-pen-deep">Remove</button>
                </li>
              ))}
            </ul>
            <button onClick={file} className="mt-4 rounded-lg bg-green px-5 py-2.5 font-semibold text-bone hover:bg-green/90">Download the cases ({count})</button>
            <p className="mt-2 text-sm text-muted">Send the file to the ScopeLock team. They add it with <code className="font-mono">python -m evals.add</code>, which checks every case, and the next scoring run puts it on the reliability page.</p>
          </>
        )}
      </section>
    </>
  )
}

export default function Reliability({ page }) {
  useEffect(() => { window.scrollTo({ top: 0 }) }, [page])
  return (
    <div className="min-h-screen">
      <Header>
        <a href="#/reliability" className={`hidden text-sm font-semibold underline-offset-2 hover:underline sm:inline ${page === 'lab' ? 'text-ink' : 'text-green'}`}>Reliability</a>
        <a href="/" className="rounded-lg border border-green/30 px-3.5 py-2 text-sm font-semibold text-green hover:bg-green-soft">
          Back<span className="hidden sm:inline"> to ScopeLock</span>
        </a>
      </Header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-5 pb-24 pt-10 focus:outline-none sm:pt-14">
        {page === 'write' ? <Writer /> : <Lab />}
      </main>
    </div>
  )
}
