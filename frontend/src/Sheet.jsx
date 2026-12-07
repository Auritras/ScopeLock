import { useLayoutEffect, useRef, useState } from 'react'
import { STATUS } from './lib.js'

export function Chip({ status, label }) {
  const s = STATUS[status]
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${s.bg} ${s.text}`}><span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />{label || s.label}</span>
}

// The request with its marks: confirmed phrases underlined in green, vague or open phrases circled in red pen.
export function RequestSheet({ text, points, lit, setLit, frame = 'mt-4 rounded-xl border border-line' }) {
  const marks = points.filter((p) => p.start >= 0 && p.status !== 'missing').sort((a, b) => a.start - b.start || b.end - a.end)
  const pieces = []
  let at = 0
  let order = 0
  for (const p of marks) {
    if (p.start < at) continue // overlapping marks: the first one wins
    if (p.start > at) pieces.push(text.slice(at, p.start))
    const delay = { '--d': `${0.25 + order++ * 0.22}s` }
    const common = {
      'data-point': p.id, style: delay, onMouseEnter: () => setLit(p.id), onMouseLeave: () => setLit(null),
      className: `${lit === p.id ? 'lit ' : ''}cursor-help`,
    }
    pieces.push(p.status === 'confirmed'
      ? <mark key={p.id} {...common} className={`${common.className} conf-mark bg-transparent text-inherit`}>{text.slice(p.start, p.end)}</mark>
      : (
        // A short phrase stays on one line, so it gets one circle and reads as one item on a narrow screen ("online
        // orders" split over two lines looked like two). A long one may wrap, with one loop per line.
        <span key={p.id} {...common} className={`${common.className} pen-circle ${p.end - p.start <= 24 ? 'whitespace-nowrap' : ''}`}>{text.slice(p.start, p.end)}</span>
      ))
    at = p.end
  }
  pieces.push(text.slice(at))
  const sheet = useRef(null)
  const loops = usePenLoops(sheet, text, points)
  return (
    <div ref={sheet} className={`sheet relative ${frame} py-[7px] pl-14 pr-5 font-mono text-[16px] leading-8 whitespace-pre-wrap break-words`}>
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
