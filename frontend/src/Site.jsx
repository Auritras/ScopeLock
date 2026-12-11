import { Suspense, lazy, useEffect, useState } from 'react'
import App from './App.jsx'

const Reliability = lazy(() => import('./Reliability.jsx'))
// #/reliability: how often ScopeLock is right. #/reliability/write: the tool for writing independent test cases.
const labPage = () => (location.hash.startsWith('#/reliability/write') ? 'write' : location.hash.startsWith('#/reliability') ? 'lab' : null)

export function Site() {
  const [page, setPage] = useState(labPage)
  useEffect(() => {
    const on = () => setPage(labPage())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  if (!page) return <App />
  return <Suspense fallback={<p className="p-10 text-muted">Loading…</p>}><Reliability page={page} /></Suspense>
}
