// The bar at the top of every screen: the name, and whatever the screen puts on the right.
export function Header({ children }) {
  return (
    <header className="border-b border-green/15 bg-bone/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4">
        <a href="/" className="flex items-center gap-2.5" aria-label="ScopeLock home">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <span className="font-display text-xl text-green">ScopeLock</span>
        </a>
        <span className="hidden text-sm text-muted sm:inline">for the BriefReady brief</span>
        <div className="ml-auto flex items-center gap-3">{children}</div>
      </div>
    </header>
  )
}
