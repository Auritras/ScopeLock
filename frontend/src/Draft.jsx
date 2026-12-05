import { PREFLIGHT } from './vague.js'

// Sits under the textarea, laid out exactly like it, so each vague word gets a red-pen underline as it is typed.
// Its text is transparent: only the marks show. Hidden from screen readers (DraftNotes says the same in words).
export function DraftMarks({ text, marks }) {
  const parts = []
  let at = 0
  const seen = {}
  for (const m of marks) {
    parts.push(text.slice(at, m.start))
    const k = m.word.toLowerCase()
    seen[k] = (seen[k] || 0) + 1
    parts.push(<mark key={`${k}-${seen[k]}`} className="draft-mark">{text.slice(m.start, m.end)}</mark>)
    at = m.end
  }
  parts.push(text.slice(at), '\n')
  return (
    <div aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words py-[7px] pl-14 pr-5 font-mono text-[17px] leading-8 text-transparent">
      {parts}
    </div>
  )
}

// Under the box while typing: three things a quote needs, ticked as they appear, and the red pen's notes.
export function DraftNotes({ text, marks }) {
  if (!text.trim()) return null
  const notes = [...new Map(marks.map((m) => [m.word.toLowerCase(), m])).values()]
  return (
    <div className="mt-4 rounded-xl border border-dashed border-green/25 bg-paper/60 px-4 py-3" aria-live="polite">
      <p className="text-sm font-semibold text-green">A first look, before the review</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {PREFLIGHT.map(([label, re]) => {
          const ok = re.test(text)
          return (
            <li key={label} className={`flex items-center gap-2 ${ok ? 'text-green' : 'text-muted'}`}>
              <svg viewBox="0 0 20 20" className={`tick h-5 w-5 ${ok ? 'is-on' : ''}`} aria-hidden="true">
                <circle cx="10" cy="10" r="8.5" />
                <path pathLength="1" d="M5.5 10.5l3 3 6-7" />
              </svg>
              <span className={ok ? 'font-semibold' : ''}>{label}</span>
              <span className="sr-only">{ok ? ': found' : ': not yet'}</span>
            </li>
          )
        })}
      </ul>
      {notes.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-hand text-[21px] leading-7 text-pen-deep">
          {notes.slice(0, 5).map((m) => (
            <li key={m.word.toLowerCase()} className="note-pop">“{m.word}” {m.note}</li>
          ))}
          {notes.length > 5 && <li className="text-muted">+{notes.length - 5} more</li>}
        </ul>
      )}
    </div>
  )
}
