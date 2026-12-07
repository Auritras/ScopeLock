import { useEffect, useRef, useState } from 'react'
import { still } from './motion.js'
import { RequestSheet } from './Sheet.jsx'

// The first screen's proof sheet: a real kind of client message is written out, then marked up exactly as ScopeLock
// reviews this text (keep the marks, notes and stamp in step with a real review of it). It plays once and rests on the finished page. With reduced motion it starts finished.
const TEXT = 'Hi! Need a site for my bakery, modern look, with online orders. ASAP pls. My nephew will send photos.'
const MARKS = [
  ['site for my bakery', 'confirmed'], ['modern look', 'unclear'], ['online orders', 'unclear'],
  ['ASAP', 'unclear'], ['My nephew will send photos', 'confirmed'],
].map(([q, status], i) => ({ id: `s${i}`, status, start: TEXT.indexOf(q), end: TEXT.indexOf(q) + q.length }))
// The text in pieces, as the marked-up sheet will break it: a short circled phrase never breaks across lines there
// (see RequestSheet), so it does not while being written either, and no line jumps when the marks appear.
const PIECES = (() => {
  const keep = MARKS.filter((m) => m.status !== 'confirmed' && m.end - m.start <= 24).sort((x, y) => x.start - y.start)
  const out = []
  let at = 0
  for (const m of keep) { if (m.start > at) out.push([at, m.start, false]); out.push([m.start, m.end, true]); at = m.end }
  if (at < TEXT.length) out.push([at, TEXT.length, false])
  return out
})()
// [the client's vague word, struck through in red pen, then what to ask instead]
const NOTES = [
  ['“modern”', 'like which 2 sites?'],
  ['ASAP', 'by which date?'],
  ['online orders', 'pickup or delivery? paid how?'],
  [null, 'no budget, no pages, no hosting'],
]

export function Specimen() {
  const [typed, setTyped] = useState(still() ? TEXT.length : 0)
  const [lit, setLit] = useState(null)
  const [seen, setSeen] = useState(false)
  const box = useRef(null)
  const done = typed >= TEXT.length

  // Start writing only once the sheet is on screen (on a phone it sits below the paste box).
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold: 0.4 })
    io.observe(box.current)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (done || !seen) return
    const t = setTimeout(() => setTyped((n) => Math.min(TEXT.length, n + 2)), typed === 0 ? 700 : 28)
    return () => clearTimeout(t)
  }, [typed, done, seen])

  return (
    <figure ref={box} className="relative mx-auto w-full max-w-lg lg:mt-6" aria-label="An example: a client request, marked up by ScopeLock"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || still()) return
        const r = e.currentTarget.getBoundingClientRect()
        e.currentTarget.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 7}deg`)
        e.currentTarget.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -7}deg`)
      }}
      onPointerLeave={(e) => { e.currentTarget.style.setProperty('--rx', '0deg'); e.currentTarget.style.setProperty('--ry', '0deg') }}>
      <div aria-hidden="true" className="halftone pointer-events-none absolute -right-8 -top-10 -z-10 h-72 w-72" />
      <div className="tilt">
      <div className="rounded-xl border border-line bg-paper shadow-[0_1px_0_#d9cfbf,0_30px_60px_-30px_rgba(15,55,43,.45)]">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs text-muted">
          <span>From a bakery owner, on WhatsApp</span>
          <span className="font-mono">9:41</span>
        </div>
        {/* Screen readers get the whole message and its marks at once, not the letters as they are written. */}
        <p className="sr-only">“{TEXT}” Confirmed: site for my bakery, my nephew will send photos. Unclear: modern look, online orders, ASAP.</p>
        <div aria-hidden="true">
          {done
            ? <RequestSheet text={TEXT} points={MARKS} lit={lit} setLit={setLit} frame="" />
            : (
              <div className="sheet py-[7px] pl-14 pr-5 font-mono text-[16px] leading-8 whitespace-pre-wrap break-words">
                {PIECES.map(([a, b, keep]) => {
                  const cut = Math.max(a, Math.min(b, typed))
                  const inner = <>{TEXT.slice(a, cut)}{typed >= a && typed < b && <span className="caret" />}<span className="text-transparent">{TEXT.slice(cut, b)}</span></>
                  return keep ? <span key={a} className="whitespace-nowrap">{inner}</span> : <span key={a}>{inner}</span>
                })}              </div>
            )}
        </div>
        <ul className="min-h-[7.5rem] px-5 pb-5 pt-3 font-hand text-[22px] leading-7">
          {done && NOTES.map(([struck, ask], i) => {
            const d = 1.6 + i * 0.6
            return (
              <li key={ask} className="note-in text-pen-deep" style={{ '--d': `${d}s` }}>
                {struck && <><s className="strike" style={{ '--d': `${d + 0.15}s` }}>{struck}</s>{' '}</>}
                <span className={struck ? 'replace' : ''} style={{ '--d': `${d + 0.45}s` }}>{ask}</span>
              </li>
            )
          })}
        </ul>
      </div>
      {done && (
        <span className="stamp absolute -bottom-5 right-4 inline-block rotate-[-6deg] border-[3px] border-pen bg-bone/90 px-3 py-1 font-mono text-sm font-medium tracking-wide text-pen-deep"
          style={{ '--d': '4s' }}>
          8 to be confirmed
        </span>
      )}
      </div>
      <figcaption className="mt-10 max-w-[44ch] text-sm leading-relaxed text-muted">
        What ScopeLock does to every request: green for what the client actually said, red pen for what two people
        could read two ways, and a note for every decision nobody mentioned.
      </figcaption>
    </figure>
  )
}
