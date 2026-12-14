import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PenButton, PenChip } from './Buttons.jsx'
import { DraftMarks, DraftNotes } from './Draft.jsx'
import { Header } from './Header.jsx'
import { CountUp } from './CountUp.jsx'
import { still, useInView } from './motion.js'
import Review from './Review.jsx'
import { reviewRequest, toJs, wakeServer } from './lib.js'
import { readScreenshot } from './ocr.js'
import { Recent } from './Recent.jsx'
import { addRecent, clearRecent, loadRecent, removeRecent, replaceRecentReview } from './recent.js'
import { SAMPLES } from './samples.js'
import { Specimen } from './Specimen.jsx'
import { vagueMarks } from './vague.js'

const MAX = 8000
// The independent set (61 real client requests) with the AI, from the blind run of 13 December 2026 (in the
// reliability page's dated runs).
const SCORES = [
  [0, 61, 'requests with a quote that was not in the client’s words. Every quote the AI gives is checked in code.'],
  [229, 303, 'missing decisions caught: the budget, the deadline, what counts as done, and the rest.'],
  [22, 288, 'decisions shown as missing when the client had in fact settled them.'],
  [120, 308, 'vague phrases caught, like “sleek”, “ASAP” or “not too expensive”. Real clients use many; this is the weakest score.'],
]
const LOOP = [
  ['Paste the request', 'Every phrase is marked confirmed or unclear, and every decision the project needs but the client never mentioned is listed as missing.'],
  ['Send the questions', 'One per open decision, most important first, as a message or as a link the client fills in on their phone.'],
  ['Paste the reply', 'Each answer lands in the brief in the client’s words. Answers that are still vague are asked back, quoting them.'],
  ['Quote with confidence', 'When every decision is settled the brief says Ready and becomes a quote: add your prices, and every line points to where the client said it. A later change of mind shows what it does to the price.'],
]

// Moving between the paste screen and the review is one movement, where the browser supports view transitions.
// Not in a tab that is not on screen: there the transition waits for the tab to be shown, and so would the change.
const swap = (fn) => (document.startViewTransition && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches
  ? document.startViewTransition(fn) : fn())

const reviewId = () => location.hash.match(/^#\/review\/([\w-]+)$/)?.[1]

export default function App() {
  const [text, setText] = useState(() => sessionStorage.getItem('sl_draft') || '')
  // { text, review }. Kept in this tab's session storage, so a refresh does not lose the review (nothing leaves the browser).
  const [result, setResult] = useState(() => {
    const saved = JSON.parse(sessionStorage.getItem('sl_result') || 'null')
    // Only a review's own address (#/review/<id>) opens a review: a reload keeps it, and one opened in a new tab or
    // after the tab was closed is reopened from this browser's recent reviews, edits and replies included. The bare
    // address is always the home page (a laptop handed to someone else does not open on the last review); the
    // recent reviews are listed there.
    const id = reviewId()
    if (!id) return null
    if (saved?.id === id && !saved.review?.pending) return saved
    const r = loadRecent().find((x) => x.id === id)
    if (!r) return null
    if (r.state) sessionStorage.setItem('sl_state', JSON.stringify(r.state))
    // A first look whose AI reading never came (the page was reloaded or closed while it read): say so, so the
    // review offers to run it again instead of waiting for ever.
    const review = r.review.pending
      ? { ...r.review, pending: false, ai: { ...r.review.ai, note: 'The page was reloaded before the AI finished reading.' } }
      : r.review
    return { text: r.text, review, id: r.id }
  })
  useEffect(() => {
    if (result) sessionStorage.setItem('sl_result', JSON.stringify(result))
    else { sessionStorage.removeItem('sl_result'); sessionStorage.removeItem('sl_state') }
  }, [result])
  const [busy, setBusy] = useState(false)
  // A review's address opened where that review was never saved (a link from someone else, another browser): say
  // why the home page opened instead, once, until they start typing.
  const [error, setError] = useState(() => (reviewId() && !result
    ? 'That review is not in this browser. Reviews are kept only in the browser they were made in, so paste the client’s request here to review it.'
    : ''))
  const [waiting, setWaiting] = useState(0) // seconds spent waiting for a sleeping server
  const running = useRef(null)
  const typing = useRef(0)
  const pending = useRef(null) // the sample being written in, until it is all there
  const box = useRef(null)
  const [picked, setPicked] = useState(null)
  const [flash, setFlash] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState('') // a screenshot being read into the box: what is happening
  const [shot, setShot] = useState(null)     // { mine } once a screenshot was read into the box, until it is edited
  const marks = useMemo(() => vagueMarks(text), [text])
  const [recent, setRecent] = useState(loadRecent)
  const [undo, setUndo] = useState(null) // the review just left with "New request", for a few seconds
  const [demo, setDemo] = useState(false) // the guided tour of the whole loop is running
  const [loopRef, loopIn] = useInView()
  const [scoreRef, scoreIn] = useInView()

  // Wake the free server on the visitor's first move (a scroll, tap, key or pointer), not on page load: a person
  // does that within a second, and a speed-test robot, which never does, sees no failed request.
  useEffect(() => {
    const events = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart', 'focusin']
    const once = () => { events.forEach((e) => removeEventListener(e, once, true)); wakeServer() }
    events.forEach((e) => addEventListener(e, once, { capture: true, passive: true }))
    return () => events.forEach((e) => removeEventListener(e, once, true))
  }, [])
  useEffect(() => () => cancelAnimationFrame(typing.current), [])

  // The box grows with the text, so the red-pen layer under it always lines up and nothing scrolls inside it.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
    fit()
    // A new width (a phone turned sideways, a resized window) rewraps the text, so fit again. Only the width is
    // watched: the height is ours to set.
    let width = el.clientWidth
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit() } })
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, result])

  // A text file or a screenshot dropped on the box (or a screenshot pasted, or picked with the button) is read into
  // it in the browser; nothing is uploaded. A screenshot of a chat keeps only the client's messages, as a reply does.
  const addFile = async (file) => {
    if (!file || busy || reading) return
    const image = file.type.startsWith('image/')
    if (!image && !file.type.startsWith('text/') && !/\.(txt|md|eml)$/i.test(file.name)) {
      return setError('Add a screenshot or a text file (.txt, .md or .eml), or paste the message.')
    }
    cancelAnimationFrame(typing.current)
    pending.current = null
    setError('')
    if (!image) {
      setText(await file.text())   // all of it: a file over the limit is said so under the box, never cut silently
      setShot(null)
    } else {
      try {
        setReading('Reading the screenshot on this device…')
        const r = await readScreenshot(file, { onProgress: (pc) => setReading(pc == null
          ? 'Getting the reader ready (the first time takes a few seconds)…' : `Reading the screenshot on this device: ${pc}%`) })
          .catch((e) => { throw /decod|image|load/i.test(e?.message || '') ? new Error('That picture could not be opened. It may be damaged; take the screenshot again.') : e })
        if (!r.client.length) {
          throw new Error(r.mine.length
            ? 'Only your own messages (on the right) were found in this screenshot. ScopeLock reviews what the client wrote.'
            : 'No text was found in that picture.')
        }
        const read = r.client.join('\n')
        setText((t) => (t.trim() ? `${t.trim()}\n${read}` : read))
        setShot({ mine: r.mine.length })
      } catch (e) {
        return setError(e.message)
      } finally {
        setReading('')
      }
    }
    setPicked(null)
    setFlash((n) => n + 1)
  }
  const drop = (e) => {
    e.preventDefault()
    setDragging(false)
    addFile(e.dataTransfer.files?.[0])
  }

  // A sample is written into the box, quickly, as if typed. Nothing runs until "Review request".
  const fill = (s) => {
    cancelAnimationFrame(typing.current)
    setError('')
    setShot(null)
    setPicked(s.label)
    setFlash((n) => n + 1)
    box.current.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' })
    if (matchMedia('(pointer: fine)').matches) box.current.focus({ preventScroll: true })
    pending.current = s.text
    if (still()) return setText(s.text)
    const t0 = performance.now()
    const dur = Math.min(1100, 300 + s.text.length * 3)
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur)
      setText(s.text.slice(0, Math.ceil(s.text.length * k)))
      if (k < 1) typing.current = requestAnimationFrame(step)
      else { box.current?.setSelectionRange(s.text.length, s.text.length); pending.current = null }
    }
    typing.current = requestAnimationFrame(step)
  }

  // "Watch the whole loop": the bakery sample is written in and reviewed, then the review screen plays the rest.
  const watch = () => {
    const s = SAMPLES[0]
    setDemo(true)
    fill(s)
    setTimeout(() => run(s.text), still() ? 200 : 1500)
  }

  // A request being typed survives a refresh (this browser tab only; nothing is sent until "Review").
  useEffect(() => { sessionStorage.setItem('sl_draft', text) }, [text])

  const reviewing = useRef(false)
  const over = [...text.trim()].length - MAX   // counted as it is sent: without spaces at the ends
  const run = async (value = text) => {
    // Review pressed while a sample is still being written in: review the whole sample, not the part shown so far.
    if (pending.current) {
      cancelAnimationFrame(typing.current)
      value = pending.current
      pending.current = null
      setText(value)
    }
    const t = value.trim()
    // One review at a time: a double click never runs it twice. A ref, not the `busy` state, which only updates
    // after a render, so three quick clicks would all have seen it false.
    if (busy || reviewing.current) return
    if (t.length < 8) return setError('Paste the client’s full message: there is not enough here to review.')
    if ([...t].length > MAX) return setError(`This is ${([...t].length - MAX).toLocaleString()} characters over the ${MAX.toLocaleString()} limit. Remove what is not about the work (signatures, older quoted messages), then review it.`)
    setError('')
    setWaiting(0)
    reviewing.current = true
    setBusy(true)
    running.current?.abort()
    running.current = new AbortController()
    const ctl = running.current
    // The AI takes a few seconds. The code checks answer at once, so they are shown first, marked as a first look,
    // and the AI's reading replaces them when it comes (see upgrade). A sample, read ahead by the server, comes back
    // from the AI at once: then the first look is skipped.
    const full = (async () => {
      let r = await reviewRequest(t, ctl.signal, setWaiting)
      // The AI's free plan is often busy for a moment: wait a little and ask once more before settling for the code checks.
      if (!r.ai?.used && !/allowance/i.test(r.ai?.note || '')) {
        await new Promise((res) => setTimeout(res, 6000))
        if (!ctl.signal.aborted) r = await reviewRequest(t, ctl.signal, setWaiting)
      }
      return { ...r, points: toJs(t, r.points) }
    })()
    full.catch(() => {}) // its failure is handled where it is awaited
    const quick = reviewRequest(t, ctl.signal, setWaiting, true)
    quick.catch(() => {})
    try {
      const first = await Promise.race([
        full.then((r) => ['full', r]),
        new Promise((res) => setTimeout(res, 400))
          .then(() => quick)
          .then((r) => ['quick', { ...r, points: toJs(t, r.points), pending: true }]),
      ])
      const review = first[1]
      // Nothing confirmed and nothing unclear: the text never says what to make (a greeting, a joke, a test). A
      // review of ten "Missing" would only confuse, so say so instead.
      if (review.points.every((p) => p.status === 'missing')) {
        return setError('This does not read like a project request yet: nothing in it says what to make. Paste the client’s message about the work, or try one of the samples below.')
      }
      const list = addRecent(t, review)
      setRecent(list)
      setUndo(null)
      // The request now lives in its review (and in Recent): the box is emptied, so a reload or the logo never brings
      // it back to have the next request pasted onto it. "Edit the request" puts it back when wanted.
      setText(''); setShot(null)
      pending.current = null
      const id = list[0]?.id
      swap(() => setResult({ text: t, review, id }))
      window.scrollTo({ top: 0 })
      if (first[0] === 'quick') {
        // the AI failed after the first look was shown: keep the code checks, with the reason
        full.then((r) => upgrade(id, r), (e) => {
          if (e.name !== 'AbortError') upgrade(id, { ...review, pending: false, ai: { ...review.ai, note: e.message } })
        })
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message)
      setDemo(false)
    } finally {
      reviewing.current = false
      setBusy(false)
    }
  }

  // The AI's reading of a review shown as a first look. Untouched, it replaces the first look at once, on the same
  // tab; once something was edited, the review offers it instead (Review's `upgrade`), so no work vanishes unasked.
  const [later, setLater] = useState(null) // { id, review }
  const shown = useRef(null)
  useEffect(() => { shown.current = result?.id })
  const take = (review) => {
    const tab = JSON.parse(sessionStorage.getItem('sl_state') || '{}')?.tab
    sessionStorage.setItem('sl_state', JSON.stringify(tab ? { tab } : {}))
    setResult((r) => ({ ...r, review, v: (r.v ?? 0) + 1 }))
  }
  const upgrade = (id, review) => {
    setRecent(replaceRecentReview(id, review))
    if (shown.current !== id) return
    if (sessionStorage.getItem('sl_touched') === id) setLater({ id, review })
    else take(review)
  }
  const takeLater = () => { if (later && shown.current === later.id) take(later.review); setLater(null) }

  // "New request" (or N, or Back) leaves the review for an empty box, but the review can be brought back for a few
  // seconds, edits and replies included. "Edit the request" keeps its text in the box.
  // `now`: Back or Forward, which switch at once. An animated switch waits for the page to paint, so a page that is not
  // painting at that moment could be left on the old screen under the new address.
  const leave = (msg = 'Started a new request.', keepText = false, now = false) => {
    if (!keepText) { setText(''); setShot(null); pending.current = null; setPicked(null) }
    setUndo({ result, state: sessionStorage.getItem('sl_state'), msg })
    setRecent(loadRecent()) // the review's latest edits and replies are in the list now
    setDemo(false)
    if (now) setResult(null)
    else swap(() => setResult(null))
  }
  // "Edit the request" goes back to the box with the request in it; the review can still be brought back.
  const edit = () => {
    setText(result.text)
    pending.current = null
    leave('Editing the request. Review it again when it is ready.', true)
    requestAnimationFrame(() => requestAnimationFrame(() => { window.scrollTo({ top: 0 }); box.current?.focus() }))
  }
  // The phone's Back button (or the browser's) on a review goes back to the request box, as "New request" does,
  // instead of leaving the site. The review gets its own history entry; leaving it by a button removes that entry,
  // so Back never needs pressing twice.
  const leaveRef = useRef(leave)
  const openRef = useRef(null)
  useEffect(() => { leaveRef.current = leave })
  useEffect(() => {
    const onReview = history.state?.sl === 'review'
    const here = location.hash.startsWith('#/review/')
    // The review has its own address, so a reload or a bookmark comes back to it. `own`: this tab pushed the entry,
    // so the one before it is the request box. A review link opened from elsewhere (Devpost, a chat) was not pushed:
    // going back from it would leave the site, so leaving it replaces the address with the home page instead.
    const url = result?.id ? `#/review/${result.id}` : location.pathname
    if (result && !onReview) history[here ? 'replaceState' : 'pushState']({ sl: 'review', own: !here }, '', url)
    else if (!result && onReview && history.state?.own) history.back()
    else if (!result && (onReview || here)) history.replaceState(null, '', location.pathname)
  }, [result])
  useEffect(() => {
    const pop = () => {
      // Forward to a review, or a review's address typed in: show that review. Back from a review: the request box.
      const id = reviewId()
      const r = id && loadRecent().find((x) => x.id === id)
      const showing = JSON.parse(sessionStorage.getItem('sl_result') || 'null')
      if (r) { if (showing?.id !== id) openRef.current(r, true); return }
      if (showing) leaveRef.current('Back at the request box.', false, true)
    }
    // A page brought back from the browser's back-forward cache (Back after a refresh) shows the screen it was left on,
    // whatever its address says now: check the address again.
    const shown = (e) => { if (e.persisted) pop() }
    addEventListener('popstate', pop)
    addEventListener('pageshow', shown)
    return () => { removeEventListener('popstate', pop); removeEventListener('pageshow', shown) }
  }, [])

  const back = () => {
    if (undo.state) sessionStorage.setItem('sl_state', undo.state)
    setUndo(null)
    swap(() => setResult(undo.result))
  }
  const open = (r, now = false) => {
    if (r.state) sessionStorage.setItem('sl_state', JSON.stringify(r.state))
    else sessionStorage.removeItem('sl_state')
    setUndo(null)
    const show = () => setResult({ text: r.text, review: r.review, id: r.id })
    if (now) show()
    else swap(show)
    window.scrollTo({ top: 0 })
  }

  useEffect(() => { openRef.current = open })
  if (result) return <Review key={`${result.id ?? result.text}-${result.v ?? 0}`} id={result.id} text={result.text} data={result.review}
    upgrade={later?.id === result.id ? takeLater : null} onNew={() => leave()} onEdit={edit} onRetry={() => run(result.text)} demo={demo} onDemoEnd={() => setDemo(false)} />

  return (
    <div className="min-h-screen overflow-x-clip">
      <Header />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-5 pb-24 pt-10 focus:outline-none sm:pt-14">
       <div className="mat relative grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
       <div>
        <h1 className="font-display text-[2.6rem] leading-[1.02] text-green sm:text-6xl">
          {['Ask', 'before', 'you', 'build.'].map((w, i) => (
            <Fragment key={w}>
              <span className={`rise ${w === 'before' ? 'relative' : ''}`} style={{ '--d': `${0.08 + i * 0.09}s` }}>
                {w}
                {w === 'before' && (
                  <svg aria-hidden="true" className="squiggle absolute -bottom-2 left-0 h-3 w-full overflow-visible" viewBox="0 0 100 12" preserveAspectRatio="none">
                    <path pathLength="100" d="M2 8 C 20 2, 30 11, 50 6 S 80 3, 98 7" />
                  </svg>
                )}
              </span>
              {i < 3 && ' '}
            </Fragment>
          ))}
        </h1>
        <p className="rise-block mt-5 max-w-[56ch] text-lg leading-relaxed text-muted" style={{ '--d': '.45s' }}>
          Paste the client’s message. ScopeLock marks what is confirmed, what is unclear and what is missing, in the
          client’s own words, and writes the questions to send back. It reads English and Hinglish, and it never
          fills a gap with a guess.
        </p>

        <form className="rise-block mt-8" style={{ '--d': '.6s' }} onSubmit={(e) => { e.preventDefault(); run() }}>
          <label htmlFor="request" className="sr-only">The client’s request</label>
          <div onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}
            className={`sheet relative rounded-xl border shadow-[0_1px_0_#d9cfbf,0_18px_40px_-24px_rgba(15,55,43,.35)] transition-colors ${dragging ? 'border-pen border-dashed' : 'border-line'}`}>
            <DraftMarks text={text} marks={marks} />
            <textarea ref={box} id="request" value={text} disabled={busy || Boolean(reading)} aria-label="The client’s request" aria-describedby="request-count"
              spellCheck={false} autoCorrect="off" autoCapitalize="sentences"
              onChange={(e) => { cancelAnimationFrame(typing.current); pending.current = null; setText(e.target.value); setError(''); setPicked(null); if (!e.target.value.trim()) setShot(null) }}
              onPaste={(e) => { const f = e.clipboardData.files[0]; if (f?.type.startsWith('image/')) { e.preventDefault(); addFile(f) } }}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run() }}
              placeholder="Need a site for my bakery, modern look, with online orders, ASAP…"
              className="relative block min-h-64 w-full resize-none overflow-hidden bg-transparent py-[7px] pl-14 pr-5 font-mono text-[17px] leading-8 text-ink placeholder:text-[#9b9282] focus:outline-none" />
            {dragging && <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-paper/85 font-hand text-3xl text-pen-deep">Drop the screenshot or text file here</span>}
            {flash > 0 && <span key={flash} aria-hidden="true" className="sheet-fill pointer-events-none absolute inset-0 rounded-xl" />}
            {busy && <span aria-hidden="true" className="scan pointer-events-none absolute inset-0 overflow-hidden rounded-xl"><i /></span>}
          </div>
          {busy ? <Reading key="reading" waiting={waiting} onStop={() => { running.current?.abort(); setWaiting(0) }} /> : (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
              <PenButton type="submit" className="text-base">Review request</PenButton>
              <label className={`cursor-pointer rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft focus-within:ring-2 focus-within:ring-green ${reading ? 'pointer-events-none opacity-50' : ''}`}>
                + Screenshot
                <input type="file" accept="image/*" className="sr-only" disabled={Boolean(reading)}
                  onChange={(e) => { addFile(e.target.files[0]); e.target.value = '' }} />
              </label>
              <span className="hidden text-sm text-muted pointer-fine:inline"><kbd className="rounded border border-line bg-paper px-1.5 font-mono text-xs">Ctrl</kbd> + <kbd className="rounded border border-line bg-paper px-1.5 font-mono text-xs">Enter</kbd><span className="hidden lg:inline"> · or drop or paste a screenshot on the box</span></span>
              <span id="request-count" className={`tabular ml-auto text-sm ${over > 0 ? 'font-semibold text-pen-deep' : 'text-muted'}`}>{(over + MAX).toLocaleString()} / {MAX.toLocaleString()}</span>
            </div>
          )}
          {/* A long paste (an email thread) is kept whole and never cut silently: its end is often the budget or the
              deadline. Say how much is over, so the reader trims what is not about the work. */}
          {over > 0 && !error && (
            <p role="status" className="mt-3 font-medium text-pen-deep">
              {over.toLocaleString()} characters over the {MAX.toLocaleString()} limit. Remove what is not about the work
              (signatures, older quoted messages) before reviewing, so nothing at the end is lost.
            </p>
          )}
          {reading && <p role="status" className="mt-3 text-sm text-green">{reading}</p>}
          {shot && !busy && !reading && (
            <p role="status" className="mt-3 text-sm text-green">
              Read from a screenshot on this device; the picture was not uploaded. Only the client’s messages were
              kept{shot.mine ? ` (${shot.mine} of yours left out)` : ''}. Check names and amounts against the picture before reviewing.
            </p>
          )}
          {error && <p role="alert" className="mt-3 font-medium text-pen-deep">{error}</p>}
          {!busy && <DraftNotes text={text} marks={marks} />}
        </form>

        {!busy && (
          <section className="rise-block mt-12" style={{ '--d': '.75s' }} aria-labelledby="try">
            <h2 id="try" className="font-semibold">No request to hand? Try one of these.</h2>
            <p className="mt-1 text-sm text-muted">It goes into the box above. Read it, change it, then press Review request.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {SAMPLES.map((s) => (
                <PenChip key={s.label} active={picked === s.label} onClick={() => fill(s)}>{s.label}</PenChip>
              ))}
            </div>
            <button type="button" onClick={watch}
              className="arrow-shift mt-5 flex w-full items-center justify-between gap-4 rounded-xl border-2 border-dashed border-green/30 px-5 py-4 text-left hover:border-green hover:bg-green-soft">
              <span>
                <span className="block font-semibold text-green">Watch the whole loop</span>
                <span className="text-sm text-muted">The bakery request, reviewed, answered twice by the client, and turned into a brief. About a minute, all real.</span>
              </span>
              <span aria-hidden="true" className="arr font-display text-2xl text-green">▶</span>
            </button>
          </section>
        )}
       </div>
       <div className="lg:row-span-2"><Specimen /></div>
       {/* After the example on a phone (it shows what ScopeLock does first); under the box on a wide screen. */}
       <div className="lg:col-start-1 lg:-mt-12">
        {!busy && <Recent list={recent} onOpen={open} onRemove={(id) => setRecent(removeRecent(id))} onClear={() => setRecent(clearRecent())} />}
       </div>
       </div>

        <section ref={loopRef} className={`rule mt-24 pt-8 ${loopIn ? 'in' : ''}`} aria-labelledby="loop">
          <h2 id="loop" className="font-display text-2xl text-green sm:text-3xl">From a vague message to a brief you can quote on</h2>
          <ol className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {LOOP.map(([title, body], i) => (
              <li key={title} className="reveal relative" style={{ '--d': `${0.15 + i * 0.12}s` }}>
                {i < LOOP.length - 1 && <span aria-hidden="true" className="connector absolute left-12 -right-6 top-6 hidden lg:block" />}
                <span className="num-pop inline-block font-display text-5xl text-pen" aria-hidden="true">{i + 1}</span>
                <h3 className="mt-2 font-semibold text-green">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section ref={scoreRef} className={`mt-20 ${scoreIn ? 'in' : ''}`} aria-labelledby="scores">
          <h2 id="scores" className="font-display text-2xl text-green sm:text-3xl">Tested on 61 real client requests</h2>
          <p className="mt-3 max-w-[62ch] leading-relaxed text-muted">
            Real [Hiring] posts from Reddit, copied word for word, none skipped for being hard, and marked by hand. With the
            AI reading, run blind on 13 December 2026:
          </p>
          <dl className="mt-8 grid gap-x-8 gap-y-8 border-y border-line py-8 sm:grid-cols-2 lg:grid-cols-4">
            {SCORES.map(([n, of, what], i) => (
              <div key={what} className="reveal flex flex-col" style={{ '--d': `${i * 0.1}s` }}>
                <dt className="order-2 mt-2 max-w-[28ch] text-sm leading-relaxed">{what}</dt>
                <dd className="order-1">
                  <span className="font-display text-4xl text-green"><CountUp to={n} run={scoreIn} /></span>
                  <span className="ml-1.5 text-lg text-muted">of {of}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 max-w-[70ch] text-sm leading-relaxed text-muted">
            The marks were drafted with Claude and checked by two of us who did not write the rules, so this is not a fully
            independent test. On our own 15 held-out requests the AI catches 16 of 19 vague words.{' '}
            <a className="font-semibold text-green underline underline-offset-2" href="#/reliability">See every case, miss and false alarm, by language and project type</a>.
          </p>
        </section>

        <p className="mt-16 max-w-[62ch] text-sm leading-relaxed text-muted">
          Nothing you paste is stored on the server; your recent reviews stay in this browser. Emails and phone numbers are hidden before any AI reads the text, and every point
          ScopeLock shows is checked against the client’s exact words.
        </p>
      </main>
      {undo && <UndoToast msg={undo.msg} onUndo={back} onDone={setUndo} />}
    </div>
  )
}

function UndoToast({ msg, onUndo, onDone }) {
  useEffect(() => {
    const t = setTimeout(() => onDone(null), 8000)
    return () => clearTimeout(t)
  }, [onDone])
  return (
    <div role="status" className="toast-in fixed inset-x-0 bottom-5 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-4 overflow-hidden rounded-xl bg-green px-5 py-3 text-sm text-bone shadow-2xl">
      {msg} The last review is in your recent reviews.
      <button type="button" onClick={onUndo} className="font-semibold text-white underline underline-offset-2">Undo</button>
      <span aria-hidden="true" className="undo-bar absolute inset-x-0 bottom-0 h-0.5 bg-pen" />
    </div>
  )
}

// What the server does, in order. Shown while it works, one step after another; the last waits for the answer.
const STEPS = [
  'Hiding emails and phone numbers',
  'Code checks: project type, vague words, the decisions it needs',
  'The AI reads it; every quote it gives is checked against the text',
  'Writing the questions, most important first',
]

function Reading({ waiting, onStop }) {
  const [step, setStep] = useState(0)
  const here = useRef(null)
  // On a short screen the steps sit below the box: bring them up, so the wait shows what is happening.
  useEffect(() => { here.current?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }) }, [])
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (waiting) return
    const t = setInterval(() => setStep((n) => Math.min(n + 1, STEPS.length - 1)), 1300)
    return () => clearInterval(t)
  }, [waiting])
  // The last step can sit for a while when the AI service is busy: say so, instead of leaving it to look stuck.
  useEffect(() => {
    if (waiting) return
    const t = setTimeout(() => setSlow(true), 9000)
    return () => clearTimeout(t)
  }, [waiting])
  return (
    <div ref={here} className="mt-5 scroll-mb-6" role="status" aria-live="polite">
      {waiting > 0 && (
        <p className="mb-3 flex flex-wrap items-baseline gap-x-3 font-medium text-green">
          <span>Waking the server (free hosting sleeps when idle): {waiting}s. The first request can take 30 to 50 seconds; after that it is quick.</span>
          <button type="button" onClick={onStop} className="text-sm text-muted underline underline-offset-2 hover:text-ink">Stop</button>
        </p>
      )}
      <ol className="grid gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-2.5 transition-colors ${i <= step && !waiting ? 'text-green' : 'text-muted/70'}`}>
            {i < step && !waiting
              ? <svg viewBox="0 0 20 20" className="tick is-on h-5 w-5 shrink-0" aria-hidden="true"><circle cx="10" cy="10" r="8.5" /><path pathLength="1" d="M5.5 10.5l3 3 6-7" /></svg>
              : <span aria-hidden="true" className={`h-5 w-5 shrink-0 rounded-full border-2 ${i === step && !waiting ? 'spin border-green/20 border-t-green' : 'border-dashed border-line'}`} />}
            <span className={i === step && !waiting ? 'font-semibold' : ''}>{s}</span>
          </li>
        ))}
      </ol>
      {slow && !waiting && <p className="mt-3 text-sm text-muted">Still working: the AI service is slower than usual right now. It usually answers within a few seconds more.</p>}
    </div>
  )
}
