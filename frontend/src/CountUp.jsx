import { useEffect, useState } from 'react'
import { still } from './motion.js'

// A number that counts up from 0 the first time it is shown. Screen readers (and copied text) get the final number
// only: the counting digits are drawn by CSS from data-n, so they are not in the page's text.
export function CountUp({ to, run }) {
  const [n, setN] = useState(still() ? to : 0)
  useEffect(() => {
    if (!run || still()) return
    let raf
    const t0 = performance.now()
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1100)
      setN(Math.round(to * (1 - (1 - k) ** 3)))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [run, to])
  return <><span aria-hidden="true" className="tabular drawn" data-n={n} /><span className="sr-only">{to}</span></>
}
