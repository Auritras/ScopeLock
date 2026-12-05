// Small helpers: the API call, positions, copying.

export async function reviewRequest(text, signal) {
  const r = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  }).catch(() => {
    throw new Error('Could not reach the ScopeLock server. Check your connection, or wait a moment if it is waking up.')
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) {
    const d = body.detail
    throw new Error(typeof d === 'string' ? d : Array.isArray(d) ? 'Paste a request of up to 8,000 characters.' : 'The review did not complete. Try again.')
  }
  return body
}

// The server counts characters the way Python does (one per code point); a JavaScript string counts
// UTF-16 units, so an emoji is 1 there and 2 here. Convert before slicing, or highlights drift after an emoji.
export function toJs(text, points) {
  if (!/[\uD800-\uDFFF]/.test(text)) return points
  const at = [0]
  for (const ch of text) at.push(at[at.length - 1] + ch.length)
  const js = (n) => at[Math.min(Math.max(n, 0), at.length - 1)]
  return points.map((p) => (p.start < 0 ? p : { ...p, start: js(p.start), end: js(p.end) }))
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const STATUS = {
  confirmed: { label: 'Confirmed', text: 'text-green', bg: 'bg-green-soft', dot: 'bg-green' },
  unclear: { label: 'Unclear', text: 'text-ochre', bg: 'bg-ochre-soft', dot: 'bg-ochre' },
  missing: { label: 'Missing', text: 'text-pen-deep', bg: 'bg-pen-soft', dot: 'bg-pen' },
}
