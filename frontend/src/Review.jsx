import { useEffect, useRef, useState } from 'react'
import { Header } from './Header.jsx'
import { STATUS, copyText, download, radioKeys, readReply, toHinglish, toJs } from './lib.js'
import { PenButton, SwapButton, Tabs } from './Buttons.jsx'
import { ReplyPanel, Was } from './Reply.jsx'
import { still } from './motion.js'
import { SAMPLES } from './samples.js'
import { saveRecentState } from './recent.js'
import { clientLink } from './share.js'
import { Chip, RequestSheet } from './Sheet.jsx'
import { PrintQuote, Quote } from './Quote.jsx'
import { NEW_QUOTE, once, openPartLine, swapItems, byYou, clientValue, partlyText, partsLeft, quoteOf, usualRates, whereSaid } from './quote.js'
import { changesOf, effectOf, keepEarlier, takeChange } from './changes.js'

const TBC = 'To be confirmed'
// The message to the client in three voices: [first message, after a reply], each [opening, sign-off].
const TONES = {
  friendly: [
    ['Hi! Before I start, a few quick questions so I build exactly what you need:', 'Thanks!'],
    ['Thanks for the answers! Just a few more so nothing is left to guess:', 'Thanks!'],
  ],
  formal: [
    ['Hello,\n\nThank you for getting in touch. Before I prepare a quote, could you please confirm the following:', 'Kind regards'],
    ['Hello,\n\nThank you for your answers. A few points still need confirming before I can quote:', 'Kind regards'],
  ],
  short: [
    ['Quick questions before I start:', ''],
    ['Thanks. A few more:', ''],
  ],
  // For clients who write in Hinglish: the questions themselves are rewritten too (by the AI, client's quotes kept).
  hinglish: [
    ['Namaste! Kaam shuru karne se pehle kuch sawaal, taaki main bilkul wahi banaun jo aapko chahiye:', 'Dhanyavaad!'],
    ['Jawab ke liye shukriya! Bas kuch aur sawaal, taaki kuch bhi andaaze pe na chhoote:', 'Dhanyavaad!'],
  ],
}
const TABS = [['points', 'Points'], ['brief', 'Brief'], ['questions', 'Questions'], ['reply', 'Reply'], ['quote', 'Quote']]

export default function Review({ id, text, data, upgrade, onNew, onEdit, onRetry, demo = false, onDemoEnd }) {
  const [retrying, setRetrying] = useState(false)
  // Edits and replies are kept in this tab's session storage with the review, so a refresh loses nothing.
  const [saved] = useState(() => JSON.parse(sessionStorage.getItem('sl_state') || 'null'))
  const [tab, setTab] = useState(saved?.tab ?? 'points')
  const [lit, setLit] = useState(null) // the point whose quote is lit up
  const [toast, setToast] = useState(null) // { msg, undo? }
  const timer = useRef(null)
  // The brief is editable; a field the user fills in counts as decided.
  // `client`: the value the client's own words gave a field, so a value typed over it is shown as yours (see byYou).
  const [fields, setFields] = useState(() => saved?.fields ?? data.brief.map((b) => {
    const value = b.value === TBC ? '' : b.value
    return { ...b, value, client: b.status === 'confirmed' ? value : '', replies: [] }
  }))
  const [checklist, setChecklist] = useState(saved?.checklist ?? data.checklist)
  const listedFrom = Object.fromEntries(data.checklist.map((c, i) => [c, data.checklist_quotes?.[i]]).filter(([, q]) => q))
  const saidAt = (item) => whereSaid(item, fields, listedFrom)
  // what a partly settled answer still leaves open, shown on the checklist beside the half that is settled
  const openLines = fields.filter((f) => !f.value.trim() && f.partial?.open?.length).map((f) => openPartLine(f.partial))
  // The client's last words on each open decision ("budget around 50k"), so a reply that answers differently is shown
  // beside them.
  const saidSoFar = (fs) => Object.fromEntries(fs.filter((f) => !f.value.trim()).map((f) => [f.decision,
    f.replies?.at(-1) || data.points.filter((p) => p.decision === f.decision && p.quote).at(-1)?.quote || '']).filter(([, v]) => v))
  const [questions, setQuestions] = useState(saved?.questions ?? data.questions)
  const [asked, setAsked] = useState(() => new Set(saved?.asked ?? data.questions.map((_, i) => i)))
  const [rounds, setRounds] = useState(saved?.rounds ?? []) // [{ reply, result }]: each reply the client sent
  const [tone, setTone] = useState(saved?.tone ?? 'friendly')
  // The quote: the user's prices and changes on top of lines worked out from the brief (see quote.js).
  const [q, setQ] = useState(() => ({ ...NEW_QUOTE, ...saved?.quote }))
  // Your name signs the message and heads the client's page: clients answer a named person more readily.
  const [name, setName] = useState(() => localStorage.getItem('sl_name') || '')
  useEffect(() => { localStorage.setItem('sl_name', name.trim()) }, [name])
  const [hi, setHi] = useState({ key: '', list: null, error: '' }) // the questions in Hinglish
  const [fresh, setFresh] = useState(() => new Set()) // decisions the last reply just moved (not saved)
  const [tour, setTour] = useState(null) // the guided tour: { step, of, say, done? }
  const [autoReply, setAutoReply] = useState(null)
  const [focusQs, setFocusQs] = useState(null) // decisions whose questions to point at, from the scope map's key
  const base = useRef(null) // the work as first shown, to tell whether anything was changed since
  useEffect(() => {
    const state = { tab, fields, checklist, questions, asked: [...asked], rounds, tone, quote: q }
    sessionStorage.setItem('sl_state', JSON.stringify(state))
    saveRecentState(text, state)
    // Anything changed but the tab: the AI's reading, when it comes, is offered rather than swapped in (see App).
    const work = JSON.stringify({ ...state, tab: '' })
    if (base.current === null) base.current = work
    else if (work !== base.current && id) sessionStorage.setItem('sl_touched', id)
  }, [id, text, tab, fields, checklist, questions, asked, rounds, tone, q])
  const needed = fields.filter((f) => f.decision !== 'other')
  const decided = needed.filter((f) => f.value.trim()).length
  const open = needed.filter((f) => !f.value.trim())
  // Sticky tabs: a line just above them says whether they are stuck. Switching section while stuck starts the new
  // section at its top instead of somewhere in the middle.
  const [sentinel, setSentinel] = useState(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (!sentinel) return
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(sentinel)
    return () => io.disconnect()
  }, [sentinel])
  const firstTab = useRef(true)
  useEffect(() => {
    if (firstTab.current) { firstTab.current = false; return }
    if (sentinel && sentinel.getBoundingClientRect().top < 0) sentinel.scrollIntoView({ block: 'start' })
  }, [tab, sentinel])

  // A reply settles open fields in the client's words; what is still vague or unanswered becomes the next questions.
  // `replace`: the last reply read again (with the AI, after a busy moment): it starts from the brief as it was before
  // that reply, so nothing is applied twice.
  // `via`: a voice note or screenshot the reply came from, so each answer says so.
  const applyReply = (reply, raw, via = null, replace = false) => {
    const base = { checklist, ...(replace && rounds.at(-1)?.before ? rounds.at(-1).before : { fields, questions }) }
    // A question the reply did not touch is asked again as it was put before ("For 'online orders': …", or as you
    // reworded it), not in the generic wording the server falls back to.
    const before = Object.fromEntries(base.questions.map((q) => [q.decision, q.text]))
    const again = (x) => (x.status === 'open' && before[x.decision] ? { ...x, question: before[x.decision] } : x)
    const answers = raw.answers.map(again)
    const by = Object.fromEntries(answers.map((a) => [a.decision, a]))
    const result = { ...raw, answers, followups: raw.followups.map((q) => (by[q.decision]?.status === 'open' && before[q.decision] ? { ...q, text: before[q.decision] } : q)) }
    // What this reply moved: settled, or answered but still vague. Highlighted once, in the map and the brief.
    // A change to something agreed replaces it (or, said vaguely, reopens it), and the old answer stays, struck through.
    const moves = (f) => by[f.decision] && by[f.decision].status !== 'open' && (!f.value.trim() || by[f.decision].was)
    setFresh(new Set(base.fields.filter(moves).map((f) => f.decision)))
    setFields(base.fields.map((f) => {
      const a = by[f.decision]
      if (!moves(f)) return f
      const replies = [...f.replies, a.quote]
      const vias = [...(f.vias || f.replies.map(() => 'reply')), via?.kind || 'reply']
      const was = a.was ? f.value.trim() || a.was : f.was
      // The rest of a partly settled answer ("Text main likhunga, logo hai") completes it: both halves are kept.
      const full = f.partial && a.status === 'answered' ? `${f.partial.said}; ${a.value}` : a.value
      const sources = f.partial?.quotes && a.status === 'answered' ? once([...f.sources, ...f.partial.quotes]) : f.sources
      if (a.status === 'answered' || a.status === 'changed') return { ...f, value: full, client: full, status: 'confirmed', replies, vias, was, sources, partial: undefined, earlier: a.earlier || f.earlier }
      const partial = a.open_parts?.length ? { said: a.value, open: a.open_parts } : f.partial
      return { ...f, value: '', client: '', status: 'unclear', replies, vias, was, partial, earlier: a.earlier || f.earlier }
    }))
    // What a reply settles to build or hand over goes on the checklist too, one line per item; a changed answer
    // takes off the items it drops.
    setChecklist(() => result.answers.reduce((cl, a) => {
      const f = base.fields.find((x) => x.decision === a.decision)
      // half an answer ("photos main dunga") lists the half that is settled
      if (a.status === 'unclear' && a.open_parts?.length) return swapItems(cl, a.decision, f?.partial?.said || '', a.value)
      if (a.status !== 'answered' && a.status !== 'changed') return cl
      const value = f?.partial && a.status === 'answered' ? `${f.partial.said}; ${a.value}` : a.value
      return swapItems(cl, a.decision, a.was || f?.value || f?.partial?.said || '', value)
    }, base.checklist))
    setQuestions(result.followups)
    setAsked(new Set(result.followups.map((_, i) => i)))
    const round = { reply, result, via, before: { fields: base.fields, questions: base.questions, checklist: base.checklist } }
    setRounds((rs) => (replace ? [...rs.slice(0, -1), round] : [...rs, round]))
    setAutoReply(null) // a tour's reply is read once, never again on the next visit to the tab
    // Count what the brief now shows: a change to something agreed is neither newly settled nor open.
    const changed = result.answers.filter((a) => a.was && a.status !== 'open').length
    const left = base.fields.filter((f) => f.decision !== 'other' && !(by[f.decision] ? (by[f.decision].status === 'answered' || by[f.decision].status === 'changed') : f.value.trim())).length
    const settled = result.settled
    say(`${via ? `The ${via.kind} read` : 'Reply read'}${result.ai?.used ? '' : ' with the code checks only'}: ${
      [settled > 0 && `${settled} settled`, changed > 0 && `${changed} ${changed === 1 ? 'change' : 'changes'} to look at in the quote`].filter(Boolean).join(', ') || 'nothing new'}${
      left ? `, ${left} still open` : ', nothing left open'}`)
  }
  // Read the last reply again, against the brief as it was before it.
  const rereadLast = async () => {
    const last = rounds.at(-1)
    if (!last?.before) return
    const base = last.before.fields.filter((f) => f.decision !== 'other')
    const result = await readReply(last.reply, base.filter((f) => !f.value.trim()).map((f) => f.decision),
      Object.fromEntries(last.before.questions.map((q) => [q.decision, q.text])),
      Object.fromEntries(base.filter((f) => f.value.trim()).map((f) => [f.decision, f.value.trim()])), undefined, undefined, data.project_type,
      saidSoFar(last.before.fields))
    result.answers = toJs(last.reply, result.answers)
    applyReply(last.reply, result, last.via, true)
  }

  // The guided tour ("Watch the whole loop"): each step shows one part of the loop, then moves on by itself. The
  // replies are the sample's own, read by the real server, so everything shown is real.
  const live = useRef({ rounds: 0, left: 0 })
  const tourTab = useRef(null) // the tab the tour itself last chose
  useEffect(() => { live.current = { rounds: rounds.length, left: needed.length - decided } })
  useEffect(() => {
    if (!demo) return
    const replies = SAMPLES.find((s) => s.text === text)?.replies || []
    let stop = false
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (n) => {
      for (let i = 0; i < 450 && !stop; i++) { if (live.current.rounds >= n) return true; await wait(200) }
      return false
    }
    const behavior = still() ? 'auto' : 'smooth'
    const top = () => window.scrollTo({ top: 0, behavior })
    // Each step scrolls to what its caption is about, on every screen size, unless it already sits within the top
    // `near` part of the screen, so the page does not jump for nothing. A tab's list is brought right to the top,
    // so it is not hidden behind the caption bar.
    const look = (id, gap = 8, near = 0.4) => setTimeout(() => {
      const el = document.getElementById(id)
      if (!el) return
      const y = el.getBoundingClientRect().top
      if (y < 0 || y > innerHeight * near) window.scrollTo({ top: y + scrollY - gap, behavior })
    }, 80)
    const show = (step, say) => setTour({ step, of: 5, say })
    const go = (k) => { tourTab.current = k; setTab(k) }
    const fail = () => { tourTab.current = null; setTour((t) => ({ ...t, done: true, say: 'The tour stopped: the server did not answer in time. Everything shown so far is real; try the Reply tab yourself.' })) }
    ;(async () => {
      show(1, 'The request, marked up: green is what the client said, red pen is what two people could read two ways, and every decision nobody mentioned is listed as missing.')
      go('points'); look('req-title'); await wait(4500); if (stop) return
      show(2, 'One question per open decision, most important first, ready to send on WhatsApp, by email, or as a page the client fills in.')
      go('questions'); look('review-tabs', 8, 0.1); await wait(4500); if (stop) return
      show(3, 'The client replies. ScopeLock reads the reply against the open decisions and keeps the client’s exact words.')
      go('reply'); look('reply', 120); setAutoReply(replies[0])
      if (!(await until(1))) return stop || fail()
      top(); await wait(3000); if (stop) return   // the summary at the top counts up as decisions settle
      show(4, 'Each answer lands in the brief, quoting the reply. What is still vague is asked back, quoting it too.')
      go('brief'); look('review-tabs', 8, 0.1); await wait(4500); if (stop) return
      show(5, 'The second reply settles what was left vague.')
      go('reply'); look('reply', 120); setAutoReply(replies[1])
      if (!(await until(2))) return stop || fail()
      top(); await wait(1200); if (stop) return
      tourTab.current = null
      const left = live.current.left
      setTour((t) => ({ ...t, step: 5, done: true, say: left
        ? `${left} ${left === 1 ? 'decision is' : 'decisions are'} still open: those go back to the client, and the loop repeats until the brief says Ready to quote.`
        : 'Every decision is settled: the brief says Ready to quote, and every line in it points to where the client said it.' }))
    })()
    return () => { stop = true; tourTab.current = null }
  }, [demo, text])
  // A tab picked by the visitor (a click, a number key, a button) while the tour runs: they have taken over, so the
  // tour stops, as with "Stop the tour". (Left running, a reply being typed in would never be read.)
  useEffect(() => {
    if (tourTab.current && tab !== tourTab.current) { tourTab.current = null; setTour(null); setAutoReply(null); onDemoEnd?.() }
  }, [tab, onDemoEnd])

  const say = (msg, undo) => {
    clearTimeout(timer.current)
    setToast({ msg, undo })
    timer.current = setTimeout(() => setToast(null), undo ? 5000 : 2400)
  }
  // Copy buttons confirm in their own label; only a failed copy needs a message.
  const copied = async (attempt) => {
    const ok = await attempt
    if (!ok) say('Copy failed: select the text and copy it')
    return ok
  }

  // One keyboard listener for the life of the screen; it always calls the latest onNew.
  const newRef = useRef(onNew)
  useEffect(() => { newRef.current = onNew }, [onNew])
  useEffect(() => {
    const key = (e) => {
      if (e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return
      const i = ['1', '2', '3', '4', '5'].indexOf(e.key)
      if (i !== -1) setTab(TABS[i][0])
      if (e.key.toLowerCase() === 'n') newRef.current()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  // The questions that go to the client: ticked, and not emptied while being reworded.
  // A question about a decision already filled in the brief (typed in by you, or settled by a reply) is not asked.
  const filled = new Set(needed.filter((f) => f.value.trim()).map((f) => f.decision))
  const sending = questions.filter((q, i) => asked.has(i) && q.text.trim() && !filled.has(q.decision))
  // A decision reopened by clearing its field in the brief gets its question back, so it is asked like the others.
  const reopen = (f) => {
    if (f.decision === 'other' || questions.some((q) => q.decision === f.decision)) return
    setQuestions((qs) => [...qs, { text: f.question || `What should we agree for “${f.label}”?`, decision: f.decision, about: f.label, priority: 'normal', id: `re-${f.decision}` }])
    setAsked((s) => new Set([...s, questions.length]))
  }
  // The project's name in the browser tab, for example "Website for bakery · ScopeLock".
  const title = titleOf(fields.find((f) => f.decision === 'deliverable')?.value) || data.project_label
  useEffect(() => {
    const before = document.title
    document.title = `${title} · ScopeLock`
    return () => { document.title = before }
  }, [title])
  // The summary's button opens a tab; on a phone the tabs are far below it, so bring them into view.
  const showTabs = () => setTimeout(() => {
    const top = document.getElementById('review-tabs')?.getBoundingClientRect().top
    if (top !== undefined && (top < 0 || top > innerHeight / 2)) window.scrollTo({ top: top + scrollY - 8, behavior: still() ? 'auto' : 'smooth' })
  }, 60)
  // In the Hinglish tone the questions are rewritten once per set of questions, and kept until they change.
  const english = sending.map((q) => q.text.trim())
  const hiKey = JSON.stringify(english)
  useEffect(() => {
    if (tone !== 'hinglish' || !english.length || hi.key === hiKey) return
    const ctl = new AbortController()
    toHinglish(english, ctl.signal).then(
      (r) => setHi({ key: hiKey, list: r.questions, error: '' }),
      (e) => { if (e.name !== 'AbortError') setHi({ key: hiKey, list: null, error: e.message }) })
    return () => ctl.abort()
  }, [tone, hiKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const hinglish = tone === 'hinglish' && hi.key === hiKey && hi.list
  const texts = hinglish ? hi.list : english
  const [intro, outro] = TONES[tone === 'hinglish' && !hinglish ? 'friendly' : tone][rounds.length ? 1 : 0]
  const signed = [outro, name.trim()].filter(Boolean).join('\n')
  const message = sending.length
    ? `${intro}\n\n${texts.map((t, i) => `${i + 1}. ${t}`).join('\n')}${signed ? `\n\n${signed}` : ''}`
    : ''

  const quote = quoteOf({ fields, checklist, q })
  // The scope change radar: what the client changed after agreeing it, what each change does to the quote, and the
  // freelancer's call on it. A kept change is measured as if it had been taken, so its effect still shows.
  const changes = changesOf(rounds, q.changes).map((c) => ({
    ...c, effect: effectOf(c, c.call === 'kept' ? takeChange(fields, c) : fields,
      c.call === 'kept' ? swapItems(checklist, c.decision, c.before, c.after) : checklist, q, usualRates()),
  }))
  const callChange = (c, call) => {
    if (call === 'kept') {
      setFields((fs) => keepEarlier(fs, c))
      setChecklist((cl) => swapItems(cl, c.decision, c.after, c.before))
    } else if (c.call === 'kept') {
      setFields((fs) => takeChange(fs, c))
      setChecklist((cl) => swapItems(cl, c.decision, c.before, c.after))
    }
    setQ((x) => ({ ...x, changes: { ...x.changes, [c.id]: call } }))
  }

  const markdown = () => [
    `# Project brief: ${data.project_label}`,
    `Drafted with ScopeLock from the client's request. "${TBC}" means the client has not said yet.`,
    ...fields.map((f) => `\n## ${f.label}\n${f.value.trim() || TBC}${{ added: '\n_Added by the freelancer: not in the client’s messages._',
      edited: `\n_Worded by the freelancer. The client’s answer: ${clientValue(f)}_` }[byYou(f)] || ''}${!f.value.trim() && f.partial ? `\n_${partlyText(f.partial)}_` : ''}${f.earlier ? `\n_Earlier the client said: ${f.earlier}_` : ''}`),
    checklist.length || openLines.length ? `\n## Deliverables checklist\n${[...checklist.map((c) => `- [ ] ${c}${saidAt(c) ? ` (client’s ${saidAt(c).from}: “${saidAt(c).quote}”)` : ''}`), ...openLines.map((c) => `- [ ] _${c}_`)].join('\n')}` : '',
    message ? `\n## Questions for the client\n${sending.map((q, i) => `${i + 1}. ${q.text}`).join('\n')}` : '',
    `\n## The client's request\n${text.split('\n').map((l) => `> ${l}`).join('\n')}`,
    ...rounds.map((r, i) => `\n## The client's reply ${i + 1}\n${r.reply.split('\n').map((l) => `> ${l}`).join('\n')}`),
  ].join('\n')

  return (
    <div className="min-h-screen">
      <Header>
        <button onClick={onNew} className="rounded-lg border border-green/30 px-3.5 py-2 text-sm font-semibold text-green hover:bg-green-soft">
          New request
        </button>
      </Header>

      <main id="main" tabIndex={-1} className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] focus:outline-none gap-8 px-5 pb-24 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Without the AI only the code checks ran: say so where it is seen, not only in "How this was read". */}
        {upgrade && (
          <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-green/30 bg-green-soft px-4 py-3 text-sm lg:col-span-2">
            <p className="min-w-0 basis-full sm:basis-0 sm:flex-1"><span className="font-semibold">The AI has finished reading.</span>{' '}
              Its reading may mark more points; showing it replaces the edits made on this first look.</p>
            <button onClick={upgrade} className="shrink-0 rounded-lg bg-green px-3.5 py-2 font-semibold text-bone hover:bg-green/90">Show the AI’s reading</button>
          </div>
        )}
        {!data.ai?.used && !data.pending && onRetry && (
          <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-dashed border-ochre/60 bg-ochre-soft/60 px-4 py-3 text-sm lg:col-span-2">
            <p className="min-w-0 flex-1"><span className="font-semibold">Only the code checks ran.</span>{' '}
              {/daily|allowance|today/i.test(data.ai?.note || '') ? 'The AI’s free allowance for today is used up' : 'The AI service did not answer'}, so
              this review finds vague words and missing decisions but does not read what the client confirmed.</p>
            <button disabled={retrying} onClick={async () => { setRetrying(true); await onRetry(); setRetrying(false) }}
              className="shrink-0 rounded-lg bg-green px-3.5 py-2 font-semibold text-bone hover:bg-green/90 disabled:opacity-60">
              {retrying ? 'Running again…' : 'Run again with the AI'}
            </button>
          </div>
        )}
        <ScopeMap title={title} fields={needed} decided={decided} fresh={fresh}
          questions={sending.length} rounds={rounds.length}
          onPick={(d) => { setTab('brief'); setTimeout(() => document.getElementById(`f-${d}`)?.focus(), 60) }}
          onAsk={() => { setTab(rounds.length ? 'reply' : 'questions'); showTabs() }}
          onQuote={() => { setTab('quote'); showTabs() }}
          onOpen={(ds) => { setFocusQs(new Set(ds)); setTab('questions') }}
          ai={data.ai} pending={data.pending && !upgrade} />
        <section aria-labelledby="req-title" className="lg:sticky lg:top-6 lg:self-start">
          <h2 id="req-title" className="font-display text-2xl text-green">The request</h2>
          <p className="mt-1 text-sm text-muted">{data.project_label} · the client’s own words, marked up</p>
          <RequestSheet text={text} points={data.points} lit={lit} setLit={setLit} />
          <Legend />
          <button onClick={onEdit} className="mt-3 text-sm font-semibold text-green underline underline-offset-2 hover:text-pen-deep">Edit the request and review it again</button>
          <HowRead ai={data.ai} />
        </section>

        <section aria-label="Review">
          {/* The tabs stay at the top while a long section scrolls; once they are stuck they get a backing. */}
          <span ref={setSentinel} id="review-tabs" aria-hidden="true" className="block h-px" />
          <div className={`sticky top-0 z-30 -mx-5 px-5 py-2 transition-[background-color,box-shadow] sm:mx-0 sm:px-0 ${stuck ? 'bg-bone shadow-[0_10px_18px_-14px_rgba(15,55,43,.45)]' : ''}`}>
            <Tabs label="Review sections" value={tab} onChange={setTab}
              tabs={TABS.map(([k, label]) => [k, label, { points: data.points.length, questions: sending.length, brief: `${decided}/${needed.length}`, reply: rounds.length || '', quote: decided === needed.length ? '✓' : '' }[k]])} />
          </div>
          <div className="mt-6">
            {tab === 'points' && <Points points={data.points} lit={lit} setLit={setLit} />}
            {tab === 'brief' && (
              <Brief asks={new Set(questions.map((q) => q.decision))} onAsk={(ds) => { setFocusQs(new Set(ds)); setTab('questions') }} changes={changes.filter((c) => c.call === 'pending').length} onChanges={() => setTab('quote')} fresh={fresh} fields={fields} setFields={setFields} onReopen={reopen} checklist={checklist} setChecklist={setChecklist} saidAt={saidAt} openLines={openLines} open={needed.length - decided} say={say}
                onCopy={() => copied(copyText(markdown()))}
                onDownload={() => { download('brief.md', markdown()); return true }}
                onDocx={async () => {
                  try {
                  const { briefDocx } = await import('./docx.js')
                  const blob = await briefDocx({ title, label: data.project_label, fields, checklist, openLines, request: text,
                    date: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
                    questions: message ? sending.map((q) => q.text) : [], replies: rounds.map((r) => r.reply) })
                  const url = URL.createObjectURL(blob)
                  Object.assign(document.createElement('a'), { href: url, download: 'brief.docx' }).click()
                  setTimeout(() => URL.revokeObjectURL(url), 1000)
                  return true
                  } catch { say('The Word file could not be made. Try again, or use Download .md.'); return false }
                }} />
            )}
            {tab === 'questions' && (
              <Questions focus={focusQs} onSeen={setFocusQs} name={name} setName={setName} hi={tone === 'hinglish' ? { busy: hi.key !== hiKey, error: hi.key === hiKey ? hi.error : '' } : null} tone={tone} setTone={setTone} subject={`A few questions about the ${data.project_label.toLowerCase()}`} questions={questions} setQuestions={setQuestions} asked={asked} setAsked={setAsked} filled={filled} message={message} onReply={() => setTab('reply')}
                onLink={async (preview) => {
                  const url = await clientLink({
                    project: data.project_label,
                    agreed: fields.filter((f) => f.value.trim()).map((f) => [f.label, f.value.trim()]),
                    questions: sending.map((q, i) => [fields.find((f) => f.decision === q.decision)?.label || 'Other', texts[i]]),
                    name: name.trim(),
                  })
                  if (preview === 'qr') return url
                  if (preview) return window.open(url, '_blank', 'noopener')
                  return copied(copyText(url))
                }}
                onCopy={() => copied(copyText(message))} />
            )}
            {tab === 'reply' && <ReplyPanel kind={data.project_type} said={saidSoFar(fields)} open={open} about={Object.fromEntries(questions.map((q) => [q.decision, q.text]))}
              settled={Object.fromEntries(needed.filter((f) => f.value.trim()).map((f) => [f.decision, f.value.trim()]))} rounds={rounds} onResult={applyReply} onReread={rereadLast} samples={SAMPLES.find((s) => s.text === text)?.replies} media={SAMPLES.find((s) => s.text === text)?.media} auto={autoReply} />}
            {tab === 'quote' && <Quote changes={changes} onChange={callChange} title={title} quote={quote} q={q} setQ={setQ} open={needed.length - decided} openLabels={open.map((f) => f.label)}
              name={name} say={say} onAsk={() => setTab(rounds.length ? 'reply' : 'questions')} />}
          </div>
          <p className="mt-10 text-sm text-muted">
            Keys: <kbd className="font-mono">1</kbd> to <kbd className="font-mono">5</kbd> switch sections ·{' '}
            <kbd className="font-mono">N</kbd> new request
          </p>
        </section>
      </main>
      <PrintBrief on={tab !== 'quote'} title={title} label={data.project_label}
        fields={fields} checklist={checklist} questions={sending} text={text} rounds={rounds} saidAt={saidAt} openLines={openLines} />
      <PrintQuote on={tab === 'quote'} title={title} label={data.project_label} quote={quote} q={q} open={needed.length - decided} name={name} />
      {tour && <Tour tour={tour} onStop={() => { setTour(null); setAutoReply(null); onDemoEnd?.() }} />}
      {toast && (
        <div role="status" className={`toast-in fixed ${tour ? 'bottom-36' : 'bottom-20 sm:bottom-5'} left-1/2 z-50 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-4 rounded-lg bg-green px-4 py-2.5 text-sm font-semibold text-bone shadow-lg sm:left-auto sm:right-5 sm:translate-x-0`}>
          {toast.msg}
          {toast.undo && <button onClick={() => { toast.undo(); setToast(null) }} className="rounded bg-bone px-2.5 py-1 text-green">Undo</button>}
        </div>
      )}
    </div>
  )
}

// The guided tour's caption: which step, what it shows, and a way out.
function Tour({ tour, onStop }) {
  return (
    <div role="status" aria-live="polite" className="toast-in fixed inset-x-3 bottom-4 z-50 mx-auto max-w-2xl rounded-2xl bg-green p-4 text-bone shadow-2xl sm:p-5">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-sm font-semibold">{tour.done ? 'That is the whole loop' : `Step ${tour.step} of ${tour.of}`}</span>
        <span className="flex flex-1 gap-1" aria-hidden="true">
          {Array.from({ length: tour.of }, (_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${i < tour.step || tour.done ? 'bg-pen' : 'bg-bone/25'}`} />
          ))}
        </span>
        <button onClick={onStop} className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold underline underline-offset-2 hover:bg-bone/10">{tour.done ? 'Close' : 'Stop the tour'}</button>
      </div>
      <p key={tour.say} className="tone-in mt-2 leading-relaxed">{tour.say}</p>
    </div>
  )
}

// A number that counts to its value, so a change (a reply read, a field filled in) is seen happening.
function Count({ to }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (shown === to) return
    const t = setTimeout(() => setShown((s) => s + (to > s ? 1 : -1)), 90)
    return () => clearTimeout(t)
  }, [shown, to])
  return <span className="tabular">{shown}</span>
}

// The brief as a document to hand over: only shown when printing (or saving as PDF). Every agreed line says where
// the client said it; everything else says "To be confirmed".
function PrintBrief({ on, title, label, fields, checklist, questions, text, rounds, saidAt, openLines = [] }) {
  const needed = fields.filter((f) => f.decision !== 'other')
  const left = needed.filter((f) => !f.value.trim()).length
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))
  return (
    <article className={on ? 'print-doc' : 'print-off'} aria-hidden="true">
      <header className="flex items-start justify-between gap-6 border-b-2 border-green pb-3">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted"><img src="/favicon.svg" alt="" className="h-5 w-5" />Project brief · {label}</p>
          <h1 className="font-display text-3xl text-green">{title}</h1>
        </div>
        <div className="text-right text-sm">
          <p>{today}</p>
          <p className={`mt-1 inline-block border-2 px-2 py-0.5 font-mono font-medium ${left ? 'border-pen text-pen-deep' : 'border-green text-green'}`}>
            {left ? `${left} to be confirmed` : 'Ready to start'}
          </p>
        </div>
      </header>
      <table className="mt-4 w-full border-collapse text-sm">
        <tbody>
          {fields.map((f) => (
            <tr key={f.decision} className="border-b border-line align-top">
              <th className="w-44 py-2 pr-4 text-left font-semibold">{f.label}</th>
              <td className="py-2">
                {f.value.trim() ? <span className="font-medium">{f.value.trim()}</span> : <span className="font-mono text-pen-deep">To be confirmed</span>}
                {!f.value.trim() && f.partial && <span className="block text-xs">{partlyText(f.partial)}</span>}
                {f.earlier && <span className="block text-xs text-muted">Earlier the client said: {f.earlier}</span>}
                {f.was && f.was !== f.value.trim() && <span className="block text-xs text-muted">Changed by the client. Before: <s>{f.was}</s></span>}
                {byYou(f) === 'added' && <span className="block text-xs text-muted">Added by the freelancer: not in the client’s messages</span>}
                {byYou(f) === 'edited' && <span className="block text-xs text-muted">Worded by the freelancer. The client’s answer: {clientValue(f)}</span>}
                {byYou(f) !== 'added' && [...once(f.sources).map((s) => ['request', s]), ...f.replies.map((s, j) => [f.vias?.[j] || 'reply', s])].map(([from, s], i) => (
                  <span key={i} className="block font-mono text-xs text-muted">Client’s {from}: “{s}”{f.value.trim() || f.partial ? '' : ', not settled yet'}</span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(checklist.length > 0 || openLines.length > 0) && (
        <section className="mt-5">
          <h2 className="font-display text-lg text-green">Deliverables</h2>
          <ul className="mt-1 text-sm">{checklist.map((c, i) => <li key={i}>☐ {c}{saidAt(c) && <span className="block pl-5 font-mono text-xs text-muted">Client’s {saidAt(c).from}: “{saidAt(c).quote}”</span>}</li>)}
            {openLines.map((c) => <li key={c} className="font-mono text-pen-deep">☐ {c}</li>)}</ul>
        </section>
      )}
      {questions.length > 0 && left > 0 && (
        <section className="mt-5">
          <h2 className="font-display text-lg text-green">Still to agree</h2>
          <ol className="mt-1 list-decimal pl-5 text-sm">{questions.map((q, i) => <li key={i}>{q.text}</li>)}</ol>
        </section>
      )}
      <section className="mt-5 text-sm">
        <h2 className="font-display text-lg text-green">The client’s words</h2>
        <p className="mt-1 whitespace-pre-wrap border-l-2 border-line pl-3 font-mono text-xs">{text}</p>
        {rounds.map((r, i) => (
          <p key={i} className="mt-2 whitespace-pre-wrap border-l-2 border-line pl-3 font-mono text-xs"><span className="font-sans font-semibold">Reply {i + 1}: </span>{r.reply}</p>
        ))}
      </section>
      <section className="mt-8 grid grid-cols-2 gap-10 text-sm" aria-label="Sign-off">
        {['Agreed by the client', 'Agreed by the freelancer'].map((who) => (
          <div key={who}>
            <p className="font-semibold">{who}</p>
            <p className="mt-8 border-b border-ink" />
            <p className="mt-1 flex justify-between text-xs text-muted"><span>Name and signature</span><span>Date</span></p>
          </div>
        ))}
      </section>
      <p className="mt-6 text-xs text-muted">Drafted with ScopeLock. Nothing in this brief was assumed: every agreed line quotes the client.</p>
    </article>
  )
}

// The page heading from the first thing being made: "Deliverable: logo; Cards" becomes "Logo".
function titleOf(value = '') {
  const t = value.split(';')[0].replace(/^[^:]{1,24}:\s*/, '').trim()
  return t && t[0].toUpperCase() + t.slice(1)
}

// The scope map: one block per decision this kind of project needs, coloured by where it stands. Clicking a block
// opens that field in the brief.
function ScopeMap({ title, fields, decided, fresh, questions, rounds, onPick, onAsk, onQuote, onOpen, ai, pending }) {
  const left = fields.length - decided
  const state = (f) => (f.value.trim() ? (byYou(f) === 'added' ? 'yours' : 'confirmed') : f.status === 'unclear' ? 'unclear' : 'missing')
  const look = {
    confirmed: 'bg-green',
    yours: 'border-2 border-green bg-transparent',
    unclear: 'bg-[repeating-linear-gradient(-45deg,#8A5A00_0_4px,#C9A35A_4px_8px)]',
    missing: 'border-2 border-dashed border-pen bg-transparent',
  }
  return (
    <section className="lg:col-span-2" aria-labelledby="scope-title">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 id="scope-title" className="font-display text-3xl leading-tight text-green sm:text-4xl">{title}</h1>
          <p className="mt-2 text-lg text-muted">
            {left === 0
              ? 'Every decision is settled. The brief is ready to quote on.'
              : <><span className="font-semibold text-green"><Count to={decided} /> of {fields.length} decisions settled.</span> {left} still open: ask before you quote.</>}
          </p>
          <Trust ai={ai} pending={pending} yours={fields.filter((f) => state(f) === 'yours').length} />
        </div>
        {left === 0 && (
          <div className="flex flex-wrap items-center gap-4">
            <span className="stamp stamp-ready inline-block border-4 border-green px-4 py-1.5 font-display text-xl tracking-wide text-green">
              Ready to quote
            </span>
            <PenButton onClick={onQuote} className="px-5">Make the quote</PenButton>
          </div>
        )}
        {left > 0 && questions > 0 && (
          <PenButton onClick={onAsk} className="px-5">
            {rounds ? 'Paste the next reply' : `Ask the ${questions} ${questions === 1 ? 'question' : 'questions'}`}
          </PenButton>
        )}
      </div>
      <ol className={`mt-6 grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-5 lg:grid-cols-10 ${left === 0 ? 'ready-wave' : ''}`} aria-label="Scope map: each decision and where it stands">
        {fields.map((f, i) => {
          const s = state(f)
          return (
            <li key={f.decision} style={{ '--i': i }}>
              <button onClick={() => onPick(f.decision)} className="group block w-full text-left" aria-label={`${f.label}: ${STATUS[s].label}`}>
                {/* Just settled by a reply: the segment fills with green from the left, then rings once. */}
                <span className={`block h-3 rounded-sm transition-colors duration-500 ${fresh.has(f.decision) && s === 'confirmed' ? 'seg-fill' : look[s]} ${fresh.has(f.decision) && s !== 'confirmed' ? 'just-settled' : ''}`} />
                <span className="mt-1.5 block text-xs leading-snug text-muted group-hover:text-ink">{f.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {/* What the three looks mean, with how many of each: hatched (unclear) and dashed (missing) are close at a glance. */}
      {/* The key doubles as the way in: open decisions go to their questions, settled ones to the brief. */}
      {(left > 0 || fields.some((f) => state(f) === 'yours')) && (
        <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" aria-label="Key to the scope map: decisions by status">
          <li className="font-semibold text-ink">Decisions:</li>
          {['confirmed', 'yours', 'unclear', 'missing'].filter((s) => s !== 'yours' || fields.some((f) => state(f) === s)).map((s) => {
            const these = fields.filter((f) => state(f) === s)
            const go = s === 'unclear' || s === 'missing' ? () => onOpen(these.map((f) => f.decision)) : () => onPick(these[0].decision)
            return (
              <li key={s}>
                <button type="button" disabled={!these.length} onClick={go}
                  aria-label={`${STATUS[s].label}: ${these.length}${!these.length ? '' : s === 'unclear' || s === 'missing' ? '. Show their questions' : '. Show in the brief'}`}
                  className="flex items-center gap-1.5 rounded-md px-1.5 py-1 enabled:hover:bg-green-soft enabled:hover:text-ink disabled:cursor-default">
                  <span aria-hidden="true" className={`inline-block h-2.5 w-5 rounded-sm ${look[s]}`} />
                  {STATUS[s].label} <span className="tabular font-semibold text-ink">{these.length}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// How far to trust this reading: who read it, what was checked, and what rests on the freelancer's word alone.
function Trust({ ai, pending, yours }) {
  if (!ai) return null
  if (pending) {
    return (
      <p role="status" className="mt-2 flex max-w-3xl items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-green/25 border-t-green motion-reduce:animate-none" />
        <span>A first look from the code checks. The AI is still reading; this updates by itself in a few seconds.</span>
      </p>
    )
  }
  const read = !ai.used
    ? 'Read with the code checks only, which miss most vague words: read the request yourself before you rely on it.'
    : ai.fallback
      ? 'Read by the backup model, then checked: every point quotes the client. Check the open points.'
      : 'Read by the AI, then checked: every point must quote the client’s own words, or it is dropped. It can still misread or miss a vague word.'
  return (
    <p className="mt-2 max-w-3xl text-sm text-muted">
      {read}
      {yours > 0 && <> {yours} {yours === 1 ? 'answer rests' : 'answers rest'} on your word alone: confirm {yours === 1 ? 'it' : 'them'} with the client.</>}
      {' '}<a href="#/reliability" className="font-semibold text-green underline underline-offset-2 hover:text-pen-deep">How often is it right?</a>
    </p>
  )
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
        <li>The brief is built from confirmed points only. Nothing was stored on the server.</li>
      </ul>
    </details>
  )
}

function Points({ points, lit, setLit }) {
  // On a phone the request is far above the list: scroll to the words, light them up, and offer the way back.
  const [from, setFrom] = useState(null)
  const show = (id) => {
    const el = document.querySelector(`[data-point="${id}"]`)
    if (!el) return
    setFrom(id)
    setLit(id)
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const back = () => {
    const el = document.getElementById(`pt-${from}`)
    el?.scrollIntoView({ block: 'center' })
    el?.focus({ preventScroll: true })
    setFrom(null)
  }
  const [only, setOnly] = useState('all') // show one kind of point, or all
  const groups = ['missing', 'unclear', 'confirmed'].map((s) => [s, points.filter((p) => p.status === s)])
  const shown = groups.filter(([s]) => only === 'all' || only === s)
  return (
    <div className="grid gap-8">
      <div>
        <div role="radiogroup" aria-label="Show points" onKeyDown={radioKeys(['all', ...groups.filter(([, ps]) => ps.length).map(([s]) => s)], only, setOnly)} className="flex flex-wrap gap-2 text-sm">
          {[['all', 'All', points.length], ...groups.map(([s, ps]) => [s, STATUS[s].label, ps.length])].map(([k, label, n]) => (
            <button key={k} role="radio" aria-checked={only === k} tabIndex={only === k ? 0 : -1} onClick={() => setOnly(k)} disabled={!n}
              className={`rounded-full border px-3.5 py-1.5 font-semibold transition-colors disabled:opacity-40 ${only === k
                ? 'border-green bg-green text-bone' : `border-line bg-paper hover:border-green/40 ${k === 'all' ? 'text-green' : STATUS[k].text}`}`}>
              {label} <span className="tabular font-normal opacity-80">{n}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-muted">
          {points.length} points about {new Set(points.map((p) => p.decision)).size} decisions: a decision can rest on more than one
          phrase, and the map above counts each decision once. Point at or tap an item to light up the words it comes from.
        </p>
      </div>
      {from && (
        <button onClick={back} className="toast-in fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-green px-5 py-2.5 text-sm font-semibold text-bone shadow-lg lg:hidden">
          ↓ Back to the points
        </button>
      )}
      {shown.map(([s, ps]) => ps.length > 0 && (
        <section key={s} aria-label={STATUS[s].label} className="tone-in">
          <h3 className={`font-display text-xl ${STATUS[s].text}`}>{STATUS[s].label}</h3>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {ps.map((p) => (
              <li key={p.id} id={`pt-${p.id}`} tabIndex={0} onMouseEnter={() => setLit(p.id)} onMouseLeave={() => setLit(null)} onClick={() => setLit(lit === p.id ? null : p.id)}
                onFocus={() => setLit(p.id)} onBlur={() => setLit(null)}
                className={`py-4 transition-colors focus-visible:bg-paper ${lit === p.id ? 'bg-paper' : ''}`}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Chip status={p.status} />
                  <span className="font-semibold">{p.title}</span>
                </div>
                {p.quote && <p className="mt-1.5 font-mono text-sm text-ink">“{p.quote}”</p>}
                {p.start >= 0 && p.status !== 'missing' && (
                  <button onClick={(e) => { e.stopPropagation(); show(p.id) }} className="mt-1 text-sm font-semibold text-green underline underline-offset-2 lg:hidden">
                    Show it in the request ↑
                  </button>
                )}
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

function Brief({ asks = new Set(), onAsk, changes, onChanges, fresh, fields, setFields, onReopen, checklist, setChecklist, saidAt, openLines, open, onCopy, onDownload, onDocx, say }) {
  const [shake, setShake] = useState(0)
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } setShake((n) => n + 1) }, [open])
  const set = (i, value) => {
    if (!value.trim() && fields[i].value.trim()) onReopen(fields[i])
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, value } : f)))
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <h3 className="font-display text-2xl text-green">Draft brief</h3>
        {open > 0
          ? <button type="button" key={shake} onClick={() => onAsk(fields.filter((f) => !f.value.trim() && asks.has(f.decision)).map((f) => f.decision))} title="Go to the questions for these"
              className={`stamp ${shake ? 'shake' : ''} inline-block rotate-[-4deg] border-[3px] border-pen px-3 py-1 font-mono text-sm font-medium tracking-wide text-pen-deep hover:bg-pen-soft/60`}>{open} to be confirmed</button>
          : <span key="ready" className="stamp stamp-ready inline-block border-[3px] border-green px-3 py-1 font-mono text-sm font-medium tracking-wide text-green">Ready to start</span>}
        <div className="grid w-full grid-cols-2 gap-2 whitespace-nowrap sm:ml-auto sm:flex sm:w-auto">
          <SwapButton onClick={onCopy} done="Copied" className="rounded-lg bg-green px-3 py-2 text-sm font-semibold text-bone hover:bg-green/90 sm:px-4">Copy brief</SwapButton>
          <button onClick={() => window.print()} aria-label="Print or save as PDF" className="rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft sm:px-4">
            <span className="sm:hidden">Save PDF</span><span className="hidden sm:inline">Print or save as PDF</span>
          </button>
          <SwapButton onClick={onDownload} done="Saved" aria-label="Download as Markdown (.md)" className="rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft sm:px-4">
            <span className="sm:hidden">.md file</span><span className="hidden sm:inline">Download .md</span>
          </SwapButton>
          <SwapButton onClick={onDocx} done="Saved" aria-label="Download as Word (.docx), editable; Google Docs opens it too" title="Editable in Word or Google Docs, for attaching to a contract"
            className="rounded-lg border border-green/30 px-3 py-2 text-sm font-semibold text-green hover:bg-green-soft sm:px-4">
            <span className="sm:hidden">Word file</span><span className="hidden sm:inline">Word (.docx)</span>
          </SwapButton>
        </div>
      </div>
      {changes > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-pen/40 bg-pen-soft/50 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1"><span className="font-semibold">The client changed {changes} agreed {changes === 1 ? 'answer' : 'answers'}.</span> Each change is in the brief already; see what it does to the price before you accept it.</span>
          <button type="button" onClick={onChanges} className="shrink-0 font-semibold text-green underline underline-offset-2 hover:text-pen-deep">Review the {changes === 1 ? 'change' : 'changes'}</button>
        </p>
      )}
      <p className="mt-2 text-sm text-muted">Built only from what the client confirmed. Fill in an open field once the client answers, and it counts as decided, marked as added by you.</p>
      {open === 0 && fields.some((f) => byYou(f) === 'added') && (
        <p className="mt-2 rounded-lg border border-ink/20 bg-paper px-3 py-2 text-sm">
          Ready, with {fields.filter((f) => byYou(f) === 'added').length} {fields.filter((f) => byYou(f) === 'added').length === 1 ? 'answer' : 'answers'} added by you:
          {' '}{fields.filter((f) => byYou(f) === 'added').map((f) => f.label).join(', ')}. Confirm {fields.filter((f) => byYou(f) === 'added').length === 1 ? 'it' : 'them'} with the client in writing before you quote.
        </p>
      )}
      <div className="mt-6 grid gap-5">
        {fields.map((f, i) => {
          const mine = byYou(f)
          const status = f.value.trim() ? (mine === 'added' ? 'yours' : 'confirmed') : f.status === 'unclear' ? 'unclear' : 'missing'
          const partly = !f.value.trim() && f.partial
          return (
            <div key={f.decision}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <label htmlFor={`f-${f.decision}`} className="font-semibold">
                  {f.label}
                  {fresh.has(f.decision) && <span className="note-pop ml-2 font-hand text-lg font-normal text-green">from the reply</span>}
                </label>
                <span className="flex items-baseline gap-3">
                  {!f.value.trim() && asks.has(f.decision) && (
                    <button type="button" onClick={() => onAsk([f.decision])} className="whitespace-nowrap text-sm font-semibold text-pen-deep underline decoration-pen/40 underline-offset-2 hover:decoration-pen"
                      aria-label={`To be confirmed: go to the question about ${f.label.toLowerCase()}`}>See the question</button>
                  )}
                  <Chip status={status} label={partly ? 'Partly settled' : undefined} />
                </span>
              </div>
              <textarea id={`f-${f.decision}`} rows={1} value={f.value} placeholder={TBC} onChange={(e) => set(i, e.target.value)}
                className={`mt-1.5 field-sizing-content block min-h-11 w-full resize-none rounded-lg border px-3 py-2 leading-6 focus:outline-none ${fresh.has(f.decision) ? 'just-settled' : ''} ${
                  f.value.trim() ? 'border-line bg-paper' : 'border-dashed border-pen/50 bg-transparent placeholder:font-mono placeholder:text-pen-deep'}`} />
              {f.was && f.was !== f.value.trim() && <p className="mt-1 text-xs text-muted">Changed by the client. Before: <Was>{f.was}</Was></p>}
              {f.kept && <p className="mt-1 text-xs">You kept the earlier answer. The client asked for <span className="font-mono">{f.kept.value}</span> in their {f.kept.via}: “{f.kept.quote}”</p>}
              {mine === 'added' && <p className="mt-1 text-xs">Added by you: not in the client’s messages. It counts as decided, and the brief and quote say it came from you.</p>}
              {mine === 'edited' && <p className="mt-1 text-xs">Your wording. The client’s answer was: <span className="font-mono">{clientValue(f)}</span></p>}
              {partly && <p className="mt-1 text-xs"><span className="font-semibold">The client said:</span> {f.partial.said}. <span className="font-semibold">Still to confirm:</span> {partsLeft(f.partial)}.</p>}
              {partly && f.partial.quotes && <p className="mt-1 font-mono text-xs text-muted">From the request: {once(f.partial.quotes).map((s) => `“${s}”`).join(', ')}</p>}
              {f.sources.length > 0 && <p className="mt-1 font-mono text-xs text-muted">From the request: {once(f.sources).map((s) => `“${s}”`).join(', ')}</p>}
              {f.replies.length > 0 && (f.value.trim() || partly
                ? f.replies.map((s, j) => <p key={j} className={`mt-1 font-mono text-xs ${partly ? 'text-muted' : 'text-green'}`}>From the client’s {f.vias?.[j] || 'reply'}: “{s}”</p>)
                : <p className="mt-1 font-mono text-xs text-ochre">The client replied {f.replies.map((s) => `“${s}”`).join(', ')}: not settled yet</p>)}
              {f.earlier && <p className="mt-1 text-xs">The client gave a different answer earlier: <Was>{f.earlier}</Was></p>}
            </div>
          )
        })}
      </div>
      <Checklist items={checklist} setItems={setChecklist} say={say} saidAt={saidAt} openLines={openLines} />
    </div>
  )
}

function Checklist({ items, setItems, say, saidAt, openLines = [] }) {
  const [draft, setDraft] = useState('')
  return (
    <section className="mt-10" aria-labelledby="cl">
      <h3 id="cl" className="font-display text-xl text-green">Deliverables checklist</h3>
      <ul className="mt-3 grid gap-2">
        {items.length === 0 && !openLines.length && <li className="text-sm text-muted">No deliverables are confirmed yet. Add them as the client confirms.</li>}
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-3 rounded-lg border border-line bg-paper px-3 py-2">
            <span aria-hidden="true" className="h-4 w-4 rounded border-2 border-green" />
            <span className="flex-1">{it}{saidAt(it) && <span className="mt-0.5 block font-mono text-xs text-muted">From the client’s {saidAt(it).from}: “{saidAt(it).quote}”</span>}</span>
            <button onClick={() => { const before = items; setItems(items.filter((_, j) => j !== i)); say(`Removed “${it}”`, () => setItems(before)) }} className="text-sm font-semibold text-muted hover:text-pen-deep" aria-label={`Remove ${it}`}>Remove</button>
          </li>
        ))}
        {openLines.map((c) => (
          <li key={c} className="flex items-center gap-3 rounded-lg border border-dashed border-pen/50 px-3 py-2">
            <span aria-hidden="true" className="h-4 w-4 rounded border-2 border-dashed border-pen/60" />
            <span className="flex-1 font-mono text-sm text-pen-deep">{c}<span className="mt-0.5 block font-sans text-xs text-muted">Not settled yet: it is in the questions for the client.</span></span>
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

// The client link as a QR code, for a client sitting across the table (or when a long link looks odd in a chat).
// The QR library loads only when asked for.
function QrButton({ make }) {
  const [svg, setSvg] = useState('')
  const show = async () => {
    if (svg) return setSvg('')
    const [{ default: qrcode }, url] = await Promise.all([import('qrcode-generator'), make()])
    const qr = qrcode(0, 'L')
    qr.addData(url)
    qr.make()
    setSvg(qr.createSvgTag({ cellSize: 3, margin: 2, scalable: true }))
  }
  return (
    <>
      <button onClick={show} aria-expanded={Boolean(svg)} className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">
        {svg ? 'Hide QR code' : 'Show QR code'}
      </button>
      {svg && (
        <figure className="w-full">
          <div role="img" aria-label="QR code of the client link" className="w-56 max-w-full rounded-lg border border-line bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }} />
          <figcaption className="mt-1 text-sm text-muted">The client scans it with their phone camera to open the page.</figcaption>
        </figure>
      )}
    </>
  )
}

function Questions({ focus, onSeen, name, setName, hi, tone, setTone, subject, questions, setQuestions, asked, setAsked, filled, message, onCopy, onReply, onLink }) {
  const toggle = (i) => setAsked((s) => {
    const n = new Set(s)
    if (n.has(i)) n.delete(i)
    else n.add(i)
    return n
  })
  // Questions can be reworded, reordered and added to. "Asked" follows each question when it moves.
  const [draft, setDraft] = useState('')
  // Sent here from the scope map's key: bring the first of those questions into view, light them up once.
  const list = useRef(null)
  useEffect(() => {
    if (!focus) return
    const first = list.current?.querySelector('[data-focus]')
    first?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    first?.querySelector('textarea')?.focus({ preventScroll: true })   // keyboard and screen-reader users land on it too
    const t = setTimeout(() => onSeen(null), 2400)
    return () => clearTimeout(t)
  }, [focus, onSeen])
  const edit = (i, text) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, text } : q)))
  const move = (i, by) => {
    const j = i + by
    setQuestions((qs) => { const n = [...qs]; [n[i], n[j]] = [n[j], n[i]]; return n })
    setAsked((s) => new Set([...s].map((k) => (k === i ? j : k === j ? i : k))))
  }
  const remove = (i) => {
    setQuestions((qs) => qs.filter((_, j) => j !== i))
    setAsked((s) => new Set([...s].filter((k) => k !== i).map((k) => (k > i ? k - 1 : k))))
  }
  const add = () => {
    const text = draft.trim()
    if (!text) return
    setQuestions((qs) => [...qs, { text, about: '', priority: 'normal', decision: 'other', own: true, id: `own-${Date.now()}` }])
    setAsked((s) => new Set([...s, questions.length]))
    setDraft('')
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <h3 className="font-display text-2xl text-green">Questions for the client</h3>
        <SwapButton onClick={onCopy} disabled={!message} done="Copied" className="ml-auto rounded-lg bg-pen px-4 py-2 text-sm font-semibold text-white shadow-[0_2px_0_#b8261a] disabled:opacity-40">Copy questions</SwapButton>
      </div>
      <p className="mt-2 text-sm text-muted">Most important first, one per open decision. Untick any you already know the answer to; click a question to reword it.</p>
      <ol ref={list} className="mt-5 grid gap-2">
        {questions.map((q, i) => { const done = filled.has(q.decision); const on = asked.has(i) && !done; const lit = focus?.has(q.decision); return (
          <li key={q.id ?? i} data-focus={lit || undefined} className={`q-row ${lit ? 'ring-2 ring-pen/70' : ''} flex items-start gap-3 rounded-lg border border-line bg-paper px-4 py-3 focus-within:border-green/50 hover:border-green/40`}>
            <input type="checkbox" checked={on} disabled={done} onChange={() => toggle(i)} aria-label={`Ask: ${q.text}`} className="mt-1.5 h-4 w-4 shrink-0 accent-[#0F372B]" />
            <span className="min-w-0 flex-1">
              <textarea rows={1} value={q.text} onChange={(e) => edit(i, e.target.value)} aria-label={`Question ${i + 1}`}
                className={`field-sizing-content block w-full resize-none rounded bg-transparent px-1 py-0.5 font-medium leading-6 hover:bg-bone/60 focus:bg-white focus:outline-none ${on ? '' : 'text-muted line-through decoration-1'}`} />
              <span className="mt-0.5 block px-1 text-sm text-muted">
                {done ? 'Settled in the brief, so it is not asked' : q.own ? 'Your own question' : <>About {q.about.length < 40 ? `“${q.about}”` : 'the request'}{q.priority === 'high' ? ' · ask first' : ''}</>}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-center gap-0.5">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move question ${i + 1} up`}
                className="grid h-7 w-7 place-items-center rounded text-muted hover:bg-green-soft hover:text-green disabled:invisible">↑</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === questions.length - 1} aria-label={`Move question ${i + 1} down`}
                className="grid h-7 w-7 place-items-center rounded text-muted hover:bg-green-soft hover:text-green disabled:invisible">↓</button>
            </span>
            {q.own && (
              <button type="button" onClick={() => remove(i)} aria-label={`Remove question ${i + 1}`}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-pen-soft hover:text-pen-deep">×</button>
            )}
          </li>
        ) })}
      </ol>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
        <label htmlFor="q-add" className="sr-only">Add your own question</label>
        <input id="q-add" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add your own question"
          className="min-w-0 flex-1 rounded-lg border border-dashed border-green/30 bg-transparent px-3 py-2 focus:border-green focus:bg-paper focus:outline-none" />
        <button className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">Add</button>
      </form>
      {message && (
        <section className="mt-8" aria-labelledby="msg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 id="msg" className="font-semibold">The message you will send</h4>
            <div role="radiogroup" aria-label="Tone of the message" onKeyDown={radioKeys(Object.keys(TONES), tone, setTone)} className="flex rounded-lg border border-line bg-paper p-0.5 text-sm">
              {Object.keys(TONES).map((t) => (
                <button key={t} role="radio" aria-checked={tone === t} tabIndex={tone === t ? 0 : -1} onClick={() => setTone(t)}
                  className={`rounded-md px-3 py-1 font-semibold capitalize transition-colors ${tone === t ? 'bg-green text-bone' : 'text-muted hover:text-green'}`}>{t}</button>
              ))}
            </div>
          </div>
          {hi?.busy && <p className="mt-2 text-sm text-green" role="status">Writing the questions in Hinglish…</p>}
          {hi?.error && <p className="mt-2 text-sm text-pen-deep" role="alert">{hi.error} The message below is in English until then.</p>}
          <pre key={tone} className="tone-in mt-2 whitespace-pre-wrap rounded-lg border border-line bg-paper p-4 font-sans leading-relaxed">{message}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="your-name" className="text-muted">Signed by</label>
            <input id="your-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder="Your name (optional)" autoComplete="name"
              className="w-52 rounded-lg border border-line bg-paper px-3 py-1.5 focus:border-green focus:outline-none" />
            <span className="text-muted">Also shown on the client’s page.</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"
              className="rounded-lg border border-green/30 px-4 py-2 font-semibold text-green hover:bg-green-soft">Send on WhatsApp</a>
            <a href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}
              className="rounded-lg border border-green/30 px-4 py-2 font-semibold text-green hover:bg-green-soft">Send by email</a>
          </div>
        </section>
      )}
      {questions.length === 0 && <p className="mt-5 rounded-lg border border-green/30 bg-green-soft px-4 py-3 font-semibold text-green">Nothing left to ask.</p>}
      {message && (
        <section className="mt-8 rounded-xl border border-green/20 bg-paper p-5" aria-labelledby="link">
          <h4 id="link" className="font-display text-lg text-green">Or send the client a page to fill in</h4>
          <p className="mt-1 text-sm text-muted">
            One link: the client sees what is agreed so far and answers each question in its own box, then sends the answers
            back from their WhatsApp or email. The link carries everything itself, so nothing is stored on any server.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <SwapButton onClick={() => onLink(false)} done="Link copied" className="rounded-lg bg-green px-4 py-2 text-sm font-semibold text-bone hover:bg-green/90">Copy client link</SwapButton>
            <button onClick={() => onLink(true)} className="rounded-lg border border-green/30 px-4 py-2 text-sm font-semibold text-green hover:bg-green-soft">See what the client sees</button>
            <QrButton make={() => onLink('qr')} />
          </div>
        </section>
      )}
      <button onClick={onReply} className="arrow-shift mt-8 flex w-full items-center justify-between gap-4 rounded-xl border-2 border-dashed border-green/30 px-5 py-4 text-left hover:border-green hover:bg-green-soft">
        <span><span className="block font-semibold text-green">Got an answer?</span><span className="text-sm text-muted">Paste the client’s reply and the brief fills itself in, in their words.</span></span>
        <span aria-hidden="true" className="arr font-display text-2xl text-green">→</span>
      </button>
    </div>
  )
}
