// The foot of every screen: who made it, where the code is, and the privacy promise in one line.
export function Footer() {
  return (
    <footer className="relative mt-8 border-t border-green/15">
      <div aria-hidden="true" className="ruler absolute inset-x-0 -top-[1px] h-2" />
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 text-sm text-muted sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="flex items-center gap-2 font-display text-lg text-green">
            <img src="/favicon.svg" alt="" className="h-6 w-6" /> ScopeLock
          </p>
          <p className="mt-2 max-w-[40ch] leading-relaxed">
            Ask before you build. Made by team GodCoders for the BriefReady brief.
          </p>
        </div>
        <div>
          <p className="font-semibold text-green">The team</p>
          <ul className="mt-2 grid gap-1">
            <li>Tanmoy Ghosh, UI/UX and frontend</li>
            <li>Auritras Maitra, backend and AI</li>
            <li>Priyabrata Mondal, research and testing</li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-green">Open</p>
          <ul className="mt-2 grid gap-1">
            <li><a className="underline underline-offset-2 hover:text-green" href="https://github.com/Auritras/ScopeLock" target="_blank" rel="noreferrer">Source code on GitHub</a></li>
            <li><a className="underline underline-offset-2 hover:text-green" href="https://github.com/Auritras/ScopeLock#tests-and-the-reliability-score" target="_blank" rel="noreferrer">How it is tested</a></li>
            <li>Press <kbd className="rounded border border-line bg-paper px-1 font-mono text-xs">?</kbd> for shortcuts</li>
          </ul>
        </div>
      </div>
    </footer>
  )
}
