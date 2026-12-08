import { useEffect, useRef, useState } from 'react'
import { PenButton } from './Buttons.jsx'
import { readReply, toJs } from './lib.js'
import { Chip, RequestSheet } from './Sheet.jsx'

const KIND = {
  answered: { status: 'confirmed', label: 'Settled' },
  changed: { status: 'confirmed', label: 'Changed' },
  unclear: { status: 'unclear', label: 'Still unclear' },
  open: { status: 'missing', label: 'Not answered' },
}

// The client answered. Paste the reply: each open decision is settled in the client's exact words, stays unclear
// with a sharper follow-up, or stays open. The brief, the meter and the questions all move on from here.
export function ReplyPanel({ open, about = {}, settled = {}, rounds, onResult, onReread, samples = [], auto = null }) {
  // The sample client's next reply is offered only while every reply so far was the sample's own: after a reply
  // you wrote yourself, "the sample client's second reply" would make no sense.
  const onSample = rounds.every((r, i) => r.reply === samples[i]?.trim())
  const sample = onSample ? samples[rounds.length] : undefined
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(0)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(false) // waiting to ask the busy AI once more
  const running = useRef(null)
  const reading = useRef(false)

  const run = async (value = draft) => {
    const t = value.trim()
    if (busy || reading.current) return   // a ref as well as the state: quick double clicks read it once
    if (t.length < 2) return setError('Paste the client’s reply first.')
    if (!open.length) return setError('Every decision in the brief is already settled.')
    if ([...t].length > 8000) return setError(`This reply is ${([...t].length - 8000).toLocaleString()} characters over the 8,000 limit. Remove older quoted messages and signatures, then read it.`)
    setError('')
    setWaiting(0)
    reading.current = true
    setBusy(true)
    running.current?.abort()
    running.current = new AbortController()
    try {
      const ask = () => readReply(t, open.map((f) => f.decision), about, settled, running.current.signal, setWaiting)
      let result = await ask()
      // The AI's free plan is often busy for a moment: wait a little and try once more before settling for the code checks.
      if (!result.ai?.used && !/allowance/i.test(result.ai?.note || '')) {
        setRetry(true)
        await new Promise((r) => setTimeout(r, 6000))
        if (!running.current.signal.aborted) {
          const again = await ask()
          if (again.ai?.used || !result.ai?.used) result = again
        }
      }
      result.answers = toJs(t, result.answers)
      onResult(t, result)
      setDraft('')
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message)
    } finally {
      reading.current = false
      setBusy(false)
      setRetry(false)
    }
  }

  // The guided tour: write the sample reply in, as if typed, then read it.
  const runRef = useRef(run)
  useEffect(() => { runRef.current = run })
  useEffect(() => {
    if (!auto) return
    let raf
    const t0 = performance.now()
    const dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.min(1600, 300 + auto.length * 6)
    const step = (now) => {
      const k = dur ? Math.min(1, (now - t0) / dur) : 1
      setDraft(auto.slice(0, Math.ceil(auto.length * k)))
      if (k < 1) raf = requestAnimationFrame(step)
      else runRef.current(auto)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [auto])

  return (
    <div>
      <h3 className="font-display text-2xl text-green">The client’s reply</h3>
      <p className="mt-2 text-sm text-muted">
        Paste what the client wrote back. ScopeLock settles each open decision in their exact words, flags answers that
        are still vague, and rewrites the questions for the next round.
      </p>

      {open.length > 0 ? (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); run() }}>
          {/* Hidden, not removed, once there is text in the box: its space stays, so nothing below jumps under the
              pointer on the way to "Read the reply". */}
          {sample && (
            <button type="button" onClick={() => setDraft(sample)} tabIndex={draft ? -1 : 0}
              className={`mb-3 flex w-full items-center gap-3 rounded-lg border border-dashed border-pen/50 bg-pen-soft/40 px-4 py-3 text-left text-sm transition-opacity hover:border-pen ${draft ? 'invisible opacity-0' : ''}`}>
              <span className="font-semibold text-pen-deep">Trying a sample?</span>
              <span className="text-ink">Fill in the sample client’s {rounds.length ? 'second ' : ''}reply</span>
            </button>
          )}
          <label htmlFor="reply" className="sr-only">The client’s reply</label>
          <div className="sheet rounded-xl border border-line">
            <textarea id="reply" value={draft} disabled={busy} spellCheck={false}
              onChange={(e) => { setDraft(e.target.value); setError('') }}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run() }}
              placeholder="Hi! Home, menu and contact pages. Budget around 20k. Need it before Diwali…"
              className="block min-h-36 w-full resize-y bg-transparent py-[7px] pl-14 pr-5 font-mono text-[16px] leading-8 text-ink placeholder:text-[#9b9282] focus:outline-none" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <PenButton disabled={busy} className="px-5 py-2.5 text-sm">{busy ? 'Reading the reply…' : 'Read the reply'}</PenButton>
            <span className="text-sm text-muted">Checks it against the {open.length} open {open.length === 1 ? 'decision' : 'decisions'}, and notices a changed answer</span>
          </div>
          {busy && waiting > 0 && !retry && <p className="mt-2 text-sm text-green" role="status">Waking the server: {waiting}s…</p>}
          {busy && retry && <p className="mt-2 text-sm text-green" role="status">The AI is busy. Trying once more in a few seconds…</p>}
          {error && <p role="alert" className="mt-2 font-medium text-pen-deep">{error}</p>}
        </form>
      ) : (
        <p className="mt-5 rounded-lg border border-green/30 bg-green-soft px-4 py-3 font-semibold text-green">Every decision is settled. The brief is ready to start.</p>
      )}

      {rounds.length === 0 && (
        <ol className="mt-8 grid gap-3 text-sm text-muted sm:grid-cols-3">
          {['Send the questions (key 3) or the client link.', 'The client answers in their own words.', 'Paste the answer here. Repeat until the brief says Ready.'].map((s, i) => (
            <li key={i} className="rounded-lg border border-dashed border-green/25 p-3">
              <span className="font-display text-lg text-green">{i + 1}</span><br />{s}
            </li>
          ))}
        </ol>
      )}

      {[...rounds].reverse().map((r, i) => <Round key={rounds.length - i} n={rounds.length - i} round={r} onReread={i === 0 && r.before ? onReread : null} />)}
    </div>
  )
}

// An answer the client has since changed, struck through in red pen.
export function Was({ children }) {
  return <s className="decoration-pen decoration-2 text-muted"><span className="sr-only">was </span>{children}</s>
}

function Round({ n, round, onReread }) {
  const [lit, setLit] = useState(null)
  const [again, setAgain] = useState('') // '' | 'busy' | an error
  const marks = round.result.answers.filter((a) => a.start >= 0)
    .map((a) => ({ id: a.decision, status: KIND[a.status].status, start: a.start, end: a.end }))
  const groups = ['changed', 'answered', 'unclear', 'open'].map((k) => [k, round.result.answers.filter((a) => a.status === k)])
  const ai = round.result.ai
  return (
    <section className="mt-10 border-t-2 border-green pt-5" aria-label={`Reply ${n}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h4 className="font-display text-xl text-green">Reply {n}</h4>
        <span className="text-sm text-muted">
          {groups[0][1].length > 0 && `${groups[0][1].length} changed · `}
          {round.result.settled} settled · {groups[2][1].length} still unclear · {groups[3][1].length} not answered
          {!ai.used && ' · code checks only'}
        </span>
      </div>
      {!ai.used && (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-dashed border-ochre/60 bg-ochre-soft/60 px-4 py-3 text-sm">
          <p className="min-w-0 flex-1"><span className="font-semibold">Read with the code checks only.</span>{' '}
            {/allowance/i.test(ai.note || '') ? 'The AI’s free allowance for today is used up' : 'The AI service was busy'}, so answers may be
            missed or taken too broadly. Check them before you send the next questions.</p>
          {onReread && (
            <button disabled={again === 'busy'} onClick={async () => { setAgain('busy'); try { await onReread(); setAgain('') } catch (e) { setAgain(e.message) } }}
              className="shrink-0 rounded-lg bg-green px-3.5 py-2 font-semibold text-bone hover:bg-green/90 disabled:opacity-60">
              {again === 'busy' ? 'Reading again…' : 'Read again with the AI'}
            </button>
          )}
          {again && again !== 'busy' && <p role="alert" className="w-full font-medium text-pen-deep">{again}</p>}
        </div>
      )}
      <RequestSheet text={round.reply} points={marks} lit={lit} setLit={setLit} />
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {groups.flatMap(([k, as]) => as.map((a) => (
          <li key={a.decision} onMouseEnter={() => setLit(a.decision)} onMouseLeave={() => setLit(null)}
            className={`grid gap-1 py-3 transition-colors ${lit === a.decision ? 'bg-paper' : ''}`}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Chip status={KIND[k].status} label={KIND[k].label} />
              <span className="font-semibold">{k === 'answered' || k === 'changed' ? a.value : a.label}</span>
            </div>
            {a.was && <p className="text-sm">{k === 'changed' ? 'Replaces' : 'Reopens'} what was agreed: <Was>{a.was}</Was></p>}
            {a.quote && <p className="font-mono text-sm">“{a.quote}”</p>}
            {k !== 'answered' && a.question && <p className="text-sm"><span className="font-semibold text-green">Ask next: </span>{a.question}</p>}
          </li>
        )))}
      </ul>
    </section>
  )
}
