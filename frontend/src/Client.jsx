import { useEffect, useState } from 'react'
import { copyText } from './lib.js'
import { answersMessage, decodeShare } from './share.js'

// What the client sees when they open the link: what is agreed so far, and the questions to answer, one box each.
// Nothing typed here leaves the browser until the client chooses to send it.
export default function Client({ code }) {
  const [data, setData] = useState(null)
  const [bad, setBad] = useState(false)
  const [answers, setAnswers] = useState(() => JSON.parse(sessionStorage.getItem(`sl_ans_${code.slice(0, 40)}`) || '{}'))
  const [copied, setCopied] = useState(false)
  const [sent, setSent] = useState('') // how the answers went: shown so the client knows it worked
  const [sendBox, setSendBox] = useState(null)
  const [atSend, setAtSend] = useState(false) // the send box is on screen, so the bar is not needed
  const [typing, setTyping] = useState(false) // an answer box has focus: the bar would sit over it
  useEffect(() => {
    if (!sendBox) return
    const io = new IntersectionObserver(([e]) => setAtSend(e.isIntersecting))
    io.observe(sendBox)
    return () => io.disconnect()
  }, [sendBox])

  useEffect(() => { decodeShare(code).then(setData, () => setBad(true)) }, [code])
  // The tab says whose questions these are and about what, not ScopeLock's own tagline.
  useEffect(() => {
    if (!data) return
    const n = data.q.length
    document.title = `Your ${data.p.toLowerCase()} project · ${n} ${n === 1 ? 'question' : 'questions'}${data.n ? ` from ${data.n}` : ''}`
  }, [data])
  useEffect(() => { sessionStorage.setItem(`sl_ans_${code.slice(0, 40)}`, JSON.stringify(answers)) }, [answers, code])

  if (bad) return (
    <Shell>
      <h1 className="font-display text-3xl text-green">This link is incomplete</h1>
      <p className="mt-3 text-lg text-muted">Part of it was probably cut off when it was copied. Ask for it to be sent again, and open the whole link.</p>
    </Shell>
  )
  if (!data) return <Shell><p className="text-muted">Opening…</p></Shell>

  const done = data.q.filter((_, i) => (answers[i] || '').trim()).length
  const message = answersMessage(data.p, data.q, answers)
  const send = encodeURIComponent(message)
  const can = done > 0 || Boolean((answers.extra || '').trim()) // something to send
  const set = (i, v) => { setSent(''); setAnswers((a) => ({ ...a, [i]: v })) }

  return (
    <Shell>
      <p className="font-mono text-sm uppercase tracking-wider text-pen-deep">{data.n ? <>Questions from <span className="normal-case">{data.n}</span></> : 'Before work starts'}</p>
      <h1 className="mt-2 font-display text-3xl leading-tight text-green sm:text-5xl">Your {data.p.toLowerCase()} project: {data.q.length} quick {data.q.length === 1 ? 'question' : 'questions'}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-muted">
        Your answers decide the price, the timeline and what “finished” means, so nothing is left to guess later.
        Answer what you can; skip what you don’t know yet.
      </p>

      {data.a.length > 0 && (
        <section className="mt-10" aria-labelledby="agreed">
          <h2 id="agreed" className="font-display text-xl text-green">Agreed so far</h2>
          <ul className="mt-3 grid gap-2">
            {data.a.map(([label, value], i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-line bg-paper px-4 py-3">
                <span aria-hidden="true" className="mt-0.5 font-bold text-green">✓</span>
                <span><span className="block text-sm text-muted">{label}</span><span className="font-medium">{value}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="qs" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}>
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="qs" className="font-display text-xl text-green">Your answers</h2>
          <span className="tabular text-sm font-semibold text-green">{done} of {data.q.length} answered</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-green/10" aria-hidden="true">
          <div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${(done / data.q.length) * 100}%` }} />
        </div>
        <ol className="mt-5 grid gap-5">
          {data.q.map(([label, text], i) => (
            <li key={i}>
              <label htmlFor={`a-${i}`} className="block">
                <span className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-muted">
                  {(answers[i] || '').trim()
                    ? <svg viewBox="0 0 20 20" className="tick is-on h-4 w-4" aria-label="Answered"><circle cx="10" cy="10" r="8.5" /><path pathLength="1" d="M5.5 10.5l3 3 6-7" /></svg>
                    : <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-dashed border-line" />}
                  {i + 1} · {label}
                </span>
                <span id={`q-${i}`} className="mt-1 block text-lg font-semibold">{text}</span>
              </label>
              <textarea id={`a-${i}`} rows={2} aria-labelledby={`q-${i}`} spellCheck={false} value={answers[i] || ''} onChange={(e) => set(i, e.target.value)}
                placeholder="Your answer"
                className="field-sizing-content mt-2 block min-h-16 w-full resize-none rounded-lg border border-line bg-paper px-3 py-2.5 leading-6 focus:border-green focus:outline-none" />
              {!(answers[i] || '').trim() && (
                <button type="button" onClick={() => set(i, 'Not sure yet')} className="mt-1.5 rounded-full border border-line px-3 py-1 text-sm text-muted hover:border-green hover:text-green">
                  Not sure yet
                </button>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-8">
          <label htmlFor="a-extra" className="block">
            <span className="font-mono text-xs uppercase tracking-wider text-muted">Optional</span>
            <span className="mt-1 block text-lg font-semibold">Anything else we should know?</span>
            <span className="block text-sm text-muted">Something the questions missed: a must-have, a worry, a site you like.</span>
          </label>
          <textarea id="a-extra" rows={2} value={answers.extra || ''} onChange={(e) => set('extra', e.target.value)} placeholder="Anything else"
            className="field-sizing-content mt-2 block min-h-16 w-full resize-none rounded-lg border border-dashed border-line bg-paper/60 px-3 py-2.5 leading-6 focus:border-green focus:bg-paper focus:outline-none" />
        </div>
      </section>

      <section ref={setSendBox} id="send-back" className="mt-10 scroll-mt-6 rounded-xl bg-green p-5 text-bone sm:p-6" aria-labelledby="send">
        <h2 id="send" className="font-display text-xl">Send your answers back</h2>
        <p className="mt-1 text-sm text-bone/90">{can ? 'They go as one message, from your own WhatsApp or email.' : 'Answer at least one question first.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a aria-disabled={!can} href={can ? `https://wa.me/?text=${send}` : undefined} target="_blank" rel="noreferrer" onClick={() => setSent('WhatsApp')}
            className={`rounded-lg px-4 py-2.5 font-semibold ${can ? 'bg-pen text-white' : 'pointer-events-none border border-dashed border-bone/50 text-bone/85'}`}>WhatsApp</a>
          <a aria-disabled={!can} href={can ? `mailto:?subject=${encodeURIComponent(`Answers: ${data.p} project`)}&body=${send}` : undefined}
            onClick={() => setSent('email')}
            className={`rounded-lg px-4 py-2.5 font-semibold ${can ? 'bg-bone text-green' : 'pointer-events-none border border-dashed border-bone/50 text-bone/85'}`}>Email</a>
          <button disabled={!can} onClick={async () => { const ok = await copyText(message); setCopied(ok); if (ok) setSent('copy'); setTimeout(() => setCopied(false), 2000) }}
            className="rounded-lg border border-bone/40 px-4 py-2.5 font-semibold disabled:border-dashed disabled:border-bone/50 disabled:text-bone/85">{copied ? 'Copied' : 'Copy'}</button>
        </div>
        {sent && (
          <p role="status" className="toast-in mt-4 rounded-lg bg-bone/10 px-3 py-2 text-sm">
            {sent === 'copy' ? 'Copied. Paste it into your reply, and that’s it.' : `Opened in ${sent}. Press send there, and that’s it.`}{' '}
            If you change an answer, send it again.
          </p>
        )}
      </section>

      {/* On a phone the send box is far below the questions: a bar keeps the progress and the way to send in reach. */}
      {can && !sent && !atSend && !typing && (
        <a href="#send-back" onClick={(e) => { e.preventDefault(); document.getElementById('send-back').scrollIntoView({ behavior: 'smooth' }) }}
          className="toast-in fixed inset-x-4 bottom-4 z-40 flex items-center justify-between gap-3 rounded-xl bg-green px-4 py-3 text-sm font-semibold text-bone shadow-2xl sm:hidden">
          <span className="tabular">{done} of {data.q.length} answered</span>
          <span>Send them back ↓</span>
        </a>
      )}

      <p className="mt-10 text-sm text-muted">
        Made with ScopeLock. This page is built from the link itself: nothing you type here is stored or sent anywhere until you send it.
      </p>
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-green/15">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-5 py-4">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span className="font-display text-lg text-green">ScopeLock</span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-10">{children}</main>
    </div>
  )
}
