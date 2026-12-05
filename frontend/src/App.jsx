import { useEffect, useRef, useState } from 'react'
import { Header } from './Header.jsx'
import Review from './Review.jsx'
import { reviewRequest, toJs, wakeServer } from './lib.js'
import { SAMPLES } from './samples.js'
import { Specimen } from './Specimen.jsx'

const MAX = 8000
// The held-out scores with the AI, as reported in the README (evals/holdout.json, `python -m evals.run --set holdout --mode ai`).
const SCORES = [
  [0, 15, 'requests with a quote that was not in the client’s words. Every quote the AI gives is checked in code.'],
  [17, 19, 'vague phrases caught, like “sleek”, “ASAP” or “not too expensive”.'],
  [58, 65, 'missing decisions caught: the budget, the deadline, what counts as done, and the rest.'],
  [2, 60, 'decisions shown as missing when the client had in fact settled them.'],
]
const LOOP = [
  ['Paste the request', 'Every phrase is marked confirmed or unclear, and every decision the project needs but the client never mentioned is listed as missing.'],
  ['Send the questions', 'One per open decision, most important first, as a message or as a link the client fills in on their phone.'],
  ['Paste the reply', 'Each answer lands in the brief in the client’s words. Answers that are still vague are asked back, quoting them.'],
  ['Quote with confidence', 'When every decision is settled the brief says Ready, and every line in it points to where the client said it.'],
]

// Moving between the paste screen and the review is one movement, where the browser supports view transitions.
const swap = (fn) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(fn) : fn())

export default function App() {
  const [text, setText] = useState(() => sessionStorage.getItem('sl_draft') || '')
  // { text, review }. Kept in this tab's session storage, so a refresh does not lose the review (nothing leaves the browser).
  const [result, setResult] = useState(() => JSON.parse(sessionStorage.getItem('sl_result') || 'null'))
  useEffect(() => {
    if (result) sessionStorage.setItem('sl_result', JSON.stringify(result))
    else { sessionStorage.removeItem('sl_result'); sessionStorage.removeItem('sl_state') }
  }, [result])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(0) // seconds spent waiting for a sleeping server
  const running = useRef(null)

  useEffect(() => { wakeServer() }, [])

  // A request being typed survives a refresh (this browser tab only; nothing is sent until "Review").
  useEffect(() => { sessionStorage.setItem('sl_draft', text) }, [text])

  const run = async (value = text) => {
    const t = value.trim()
    if (busy) return // one review at a time: a double click never runs it twice
    if (t.length < 8) return setError('Paste the client’s full message: there is not enough here to review.')
    setError('')
    setWaiting(0)
    setBusy(true)
    running.current?.abort()
    running.current = new AbortController()
    try {
      const review = await reviewRequest(t, running.current.signal, setWaiting)
      review.points = toJs(t, review.points)
      swap(() => setResult({ text: t, review }))
      window.scrollTo({ top: 0 })
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (result) return <Review text={result.text} data={result.review} onNew={() => swap(() => setResult(null))} />

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:pt-14">
       <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
       <div>
        <h1 className="font-display text-[2.6rem] leading-[1.02] text-green sm:text-6xl">Ask before you build.</h1>
        <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-muted">
          Paste the client’s message. ScopeLock marks what is confirmed, what is unclear and what is missing, in the
          client’s own words, and writes the questions to send back. It never fills a gap with a guess.
        </p>

        <form className="mt-8" onSubmit={(e) => { e.preventDefault(); run() }}>
          <label htmlFor="request" className="sr-only">The client’s request</label>
          <div className="sheet rounded-xl border border-line shadow-[0_1px_0_#d9cfbf,0_18px_40px_-24px_rgba(15,55,43,.35)]">
            <textarea id="request" value={text} maxLength={MAX} disabled={busy}
              onChange={(e) => { setText(e.target.value); setError('') }}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run() }}
              placeholder="Need a site for my bakery, modern look, with online orders, ASAP…"
              className="block min-h-64 w-full resize-y bg-transparent py-[7px] pl-14 pr-5 font-mono text-[17px] leading-8 text-ink placeholder:text-[#9b9282] focus:outline-none" />
          </div>
          {busy ? <Reading waiting={waiting} /> : (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
              <button type="submit" className="rounded-lg bg-pen px-6 py-3 text-base font-semibold text-white shadow-[0_2px_0_#b8261a] transition-transform hover:-translate-y-px active:translate-y-px">
                Review request
              </button>
              <span className="text-sm text-muted"><kbd className="rounded border border-line bg-paper px-1.5 font-mono text-xs">Ctrl</kbd> + <kbd className="rounded border border-line bg-paper px-1.5 font-mono text-xs">Enter</kbd></span>
              <span className="tabular ml-auto text-sm text-muted">{text.length.toLocaleString()} / {MAX.toLocaleString()}</span>
            </div>
          )}
          {error && <p role="alert" className="mt-3 font-medium text-pen-deep">{error}</p>}
        </form>

        {!busy && (
          <section className="mt-12" aria-labelledby="try">
            <h2 id="try" className="font-semibold">No request to hand? Try one of these.</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {SAMPLES.map((s) => (
                <button key={s.label} type="button" onClick={() => { setText(s.text); run(s.text) }}
                  className="rounded-full border border-green/25 bg-paper px-4 py-2 text-sm font-medium text-green hover:border-green hover:bg-green-soft">
                  {s.label}
                </button>
              ))}
            </div>
          </section>
        )}
       </div>
       <Specimen />
       </div>

        <section className="mt-24 border-t-2 border-green pt-8" aria-labelledby="loop">
          <h2 id="loop" className="font-display text-2xl text-green sm:text-3xl">From a vague message to a brief you can quote on</h2>
          <ol className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {LOOP.map(([title, body], i) => (
              <li key={title}>
                <span className="font-display text-5xl text-pen" aria-hidden="true">{i + 1}</span>
                <h3 className="mt-2 font-semibold text-green">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-20" aria-labelledby="scores">
          <h2 id="scores" className="font-display text-2xl text-green sm:text-3xl">Tested on requests it had never seen</h2>
          <p className="mt-3 max-w-[62ch] leading-relaxed text-muted">
            15 hand-marked client requests, frozen before ScopeLock was first run on them and never tuned on. With the AI reading:
          </p>
          <dl className="mt-8 grid gap-x-8 gap-y-8 border-y border-line py-8 sm:grid-cols-2 lg:grid-cols-4">
            {SCORES.map(([n, of, what]) => (
              <div key={what}>
                <dt className="sr-only">{what}</dt>
                <dd>
                  <span className="font-display text-4xl text-green">{n}</span>
                  <span className="ml-1.5 text-lg text-muted">of {of}</span>
                  <p className="mt-2 max-w-[28ch] text-sm leading-relaxed">{what}</p>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 max-w-[70ch] text-sm leading-relaxed text-muted">
            Our own team wrote and marked the test requests, so this is not an independent test. The method, the scores
            without the AI, and every caveat are in the{' '}
            <a className="font-semibold text-green underline underline-offset-2" href="https://github.com/Auritras/ScopeLock#tests-and-the-reliability-score" target="_blank" rel="noreferrer">repository</a>.
          </p>
        </section>

        <p className="mt-16 max-w-[62ch] text-sm leading-relaxed text-muted">
          Nothing you paste is stored. Emails and phone numbers are hidden before any AI reads the text, and every point
          ScopeLock shows is checked against the client’s exact words.
        </p>
      </main>
    </div>
  )
}

function Reading({ waiting }) {
  return (
    <div className="mt-5" role="status" aria-live="polite">
      <p className="font-medium text-green">
        {waiting
          ? `Waking the server (free hosting sleeps when idle): ${waiting}s. This happens once, then it is quick.`
          : 'Reading the request: checking every phrase against the client’s words…'}
      </p>
      <div className="mt-3 grid gap-2" aria-hidden="true">
        {[92, 76, 84].map((w) => <div key={w} className="skeleton h-3 rounded" style={{ width: `${w}%` }} />)}
      </div>
    </div>
  )
}
