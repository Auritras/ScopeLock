import { useEffect, useRef } from 'react'

const KEYS = [
  [['Ctrl', 'Enter'], 'Review the request, or read the reply'],
  [['1'], 'Points'], [['2'], 'Brief'], [['3'], 'Questions'], [['4'], 'Reply'],
  [['N'], 'Start a new request'],
  [['?'], 'Show or hide these shortcuts'],
]

// The bar at the top of every screen: the name, whatever the screen puts on the right, and the shortcuts (press ?).
export function Header({ children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const key = (e) => {
      if (e.key !== '?' || e.target.closest?.('input, textarea')) return
      const d = dialog.current
      if (d.open) d.close()
      else d.showModal()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <header className="relative border-b border-green/15 bg-bone/90">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only z-50 rounded-lg bg-green px-4 py-2 font-semibold text-bone focus:not-sr-only focus:absolute focus:left-4 focus:top-3">Skip to the content</a>
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
        <a href="/" className="logo flex items-center gap-2.5" aria-label="ScopeLock home">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <span className="font-display text-xl text-green">ScopeLock</span>
        </a>
        <span className="hidden text-sm text-muted sm:inline">for the BriefReady brief</span>
        <div className="ml-auto flex items-center gap-3">
          {children}
          <button type="button" onClick={() => dialog.current.showModal()} aria-label="Keyboard shortcuts"
            className="hidden h-9 w-9 place-items-center rounded-full border border-green/25 font-mono text-sm font-semibold text-green hover:bg-green-soft sm:grid">?</button>
        </div>
      </div>
      <div aria-hidden="true" className="ruler absolute inset-x-0 -bottom-[9px] h-2" />
      <dialog ref={dialog} onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}
        className="keys m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border border-line bg-paper p-0 text-ink shadow-2xl backdrop:bg-green/40 backdrop:backdrop-blur-sm">
        <div className="p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl text-green">Keyboard shortcuts</h2>
            <button type="button" onClick={() => dialog.current.close()} className="text-sm font-semibold text-green underline underline-offset-2">Close</button>
          </div>
          <dl className="mt-4 divide-y divide-line">
            {KEYS.map(([keys, what]) => (
              <div key={what} className="flex items-center justify-between gap-4 py-2 text-sm">
                <dt className="flex gap-1">{keys.map((k) => <kbd key={k} className="rounded border border-line bg-bone px-1.5 font-mono text-xs">{k}</kbd>)}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted">Number keys and N work on the review screen.</p>
        </div>
      </dialog>
    </header>
  )
}
