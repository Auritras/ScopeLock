import { useLayoutEffect, useRef, useState } from 'react'

// The main action, in red pen. Hover or keyboard focus: four green corner marks close in and lock onto it (the
// viewfinder: scope, locked), and the label rolls over to a fresh copy. Pressing it gives a short springy squash.
export function PenButton({ children, className = '', ...props }) {
  return (
    <button aria-label={typeof children === 'string' ? children : undefined} {...props} className={`pen-btn vf relative inline-flex items-center justify-center rounded-lg bg-pen px-6 py-3 font-semibold text-white shadow-[0_2px_0_#b8261a] disabled:opacity-60 ${className}`}>
      <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
      <Roll>{children}</Roll>
    </button>
  )
}

// A label that rolls up to an identical copy of itself on hover. The copy is hidden from screen readers.
function Roll({ children }) {
  if (typeof children !== 'string') return children
  return (
    <span className="roll">
      <span className="roll-in">{children}<span aria-hidden="true" className="drawn" data-n={children} /></span>
    </span>
  )
}

// A button whose label swaps sideways to a confirmation when its action works ("Copy brief" → "✓ Copied").
// `onClick` returns true when it worked and false when it did not; on false the label stays.
export function SwapButton({ children, done = 'Done', onClick, className = '', ...props }) {
  const [ok, setOk] = useState(false)
  const timer = useRef(null)
  return (
    <button {...props} className={`swap ${ok ? 'is-done' : ''} ${className}`}
      onClick={async (e) => {
        const worked = await onClick?.(e)
        if (worked === false) return
        clearTimeout(timer.current)
        setOk(true)
        timer.current = setTimeout(() => setOk(false), 1800)
      }}>
      <span className="swap-a">{children}</span>
      {/* Drawn by CSS, so "✓ Copied" is not in the page's text before anything was copied; the status line reads it. */}
      <span className="swap-b drawn" aria-hidden="true" data-n={`✓ ${done}`} />
      <span className="sr-only" role="status">{ok ? done : ''}</span>
    </button>
  )
}

// Tabs with one green marker that glides to the chosen tab. The light labels are a copy of the row clipped to the
// marker, so the text turns light exactly where the marker is, all the way through the glide (never dark on dark).
export function Tabs({ tabs, value, onChange, label }) {
  const box = useRef(null)
  const [mark, setMark] = useState(null)
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current?.querySelector('[aria-selected="true"]')
      if (el) setMark({ x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight, y: el.offsetTop, W: box.current.clientWidth, H: box.current.clientHeight })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(box.current)
    box.current.querySelectorAll('[role="tab"]').forEach((el) => ro.observe(el)) // fonts loading change tab widths
    return () => ro.disconnect()
  }, [value])
  // The usual keys for tabs: one Tab stop for the row, then the arrows (and Home, End) move between the tabs.
  const keys = (e) => {
    const i = tabs.findIndex(([k]) => k === value)
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const n = (to + tabs.length) % tabs.length
    onChange(tabs[n][0])
    box.current.querySelectorAll('[role="tab"]')[n]?.focus()
  }
  return (
    <div ref={box} role="tablist" aria-label={label} onKeyDown={keys} className="relative flex gap-1 rounded-xl border border-green/15 bg-paper p-1">
      {mark && <span aria-hidden="true" className="tab-mark absolute rounded-lg bg-green"
        style={{ transform: `translate(${mark.x}px, ${mark.y}px)`, width: mark.w, height: mark.h, left: 0, top: 0 }} />}
      {mark && (
        <div aria-hidden="true" className="tab-clip pointer-events-none absolute inset-0 z-20 flex gap-1 p-1"
          style={{ clipPath: `inset(${mark.y}px ${mark.W - mark.x - mark.w}px ${mark.H - mark.y - mark.h}px ${mark.x}px round 8px)` }}>
          {tabs.map(([k, text, count]) => (
            <span key={k} className="flex-1 rounded-lg px-1.5 sm:px-3 py-2.5 text-center text-sm font-semibold text-bone">
              <span className="drawn" data-n={text} /> <span className="drawn tabular font-normal opacity-75" data-n={count ?? ''} />
            </span>
          ))}
        </div>
      )}
      {tabs.map(([k, text, count], i) => (
        <button key={k} role="tab" aria-selected={value === k} tabIndex={value === k ? 0 : -1} onClick={() => onChange(k)}
          className={`relative z-10 flex-1 rounded-lg px-1.5 sm:px-3 py-2.5 text-sm font-semibold text-green ${value === k ? '' : 'hover:bg-green-soft'}`}>
          {text} <span className="tabular font-normal opacity-75">{count}</span>
          <span className="sr-only"> (key {i + 1})</span>
        </button>
      ))}
    </div>
  )
}

// A sample to try: hovering it draws a red-pen loop around it, the mark ScopeLock puts on vague phrases.
export function PenChip({ children, active = false, ...props }) {
  return (
    <button type="button" aria-pressed={active} {...props}
      className="pen-chip relative rounded-full border border-green/25 bg-paper px-4 py-2 text-sm font-medium text-green">
      {children}
      <svg aria-hidden="true" className="pointer-events-none absolute -inset-[5px] h-[calc(100%+10px)] w-[calc(100%+10px)] overflow-visible">
        <rect x="1.5" y="1.5" rx="20" pathLength="1" />
      </svg>
    </button>
  )
}
