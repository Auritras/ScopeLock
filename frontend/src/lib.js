// Small helpers: the API call, positions, copying.

const API = import.meta.env.VITE_API_URL || ''

// The free server sleeps when nobody has used it for a while and takes up to a minute to wake.
// Start waking it as soon as the page opens, so it is usually ready by the time someone pastes.
// `awake`: the server has answered since the page opened. Until it has, a slow answer is the server waking (the host
// holds the request open while it starts, with no error to see), so the page says so instead of blaming the AI.
let awake = false
export function wakeServer() {
  fetch(`${API}/api/health`).then((r) => { if (r.ok) awake = true }).catch(() => {})
}

// One review. While the server is waking (no answer, or 502/503/504 from the host), keep trying for about
// a minute and tell the page, so it can say so instead of failing.
// `quick`: the code checks alone, back in under a second, shown while the AI reads (it is not rate limited).
export const reviewRequest = (text, signal, onWaiting, quick = false) =>
  post('/api/review', quick ? { text, quick: true } : { text }, signal, onWaiting)

// The client's reply, read against the decisions still open in the brief.
// `about`: the question last asked for each open decision, so a reply that answers only part of one ("Pickup only")
// is asked for just the rest.
export const readReply = (reply, open, about, settled, signal, onWaiting, kind = '', said = {}) =>
  post('/api/reply', { reply, open, about, settled, kind, said }, signal, onWaiting)
export const toHinglish = (questions, signal) => post('/api/hinglish', { questions }, signal)
// A voice note as text (Whisper, on the server, which holds the key). The audio goes as it is, not as JSON.
export const transcribe = (file, signal, onWaiting) => post('/api/transcribe', file, signal, onWaiting,
  { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || 'voice-note.ogg') })

async function post(path, payload, signal, onWaiting = () => {}, raw = null) {
  const started = Date.now()
  const since = () => Math.round((Date.now() - started) / 1000)
  const ticker = setInterval(() => { if (!awake && Date.now() - started > 3000) onWaiting(since()) }, 1000)
  try {
    return await send(path, payload, signal, onWaiting, raw, started, since)
  } finally {
    clearInterval(ticker)
  }
}

async function send(path, payload, signal, onWaiting, raw, started, since) {
  let r
  for (let attempt = 0; ; attempt++) {
    r = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: raw || { 'Content-Type': 'application/json' },
      body: raw ? payload : JSON.stringify(payload),
      signal,
    }).catch((e) => (e.name === 'AbortError' ? Promise.reject(e) : null))
    const waking = !r || [502, 503, 504].includes(r.status)
    if (!waking) { awake = true; break }
    if (Date.now() - started > 75000) {
      throw new Error('The ScopeLock server did not answer. Check your connection and try again.')
    }
    onWaiting(since())
    // Stop (an abort) ends the pause at once, not after it.
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, attempt < 3 ? 2000 : 4000)
      signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Stopped', 'AbortError')) }, { once: true })
    })
  }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) {
    const d = body.detail
    throw new Error(typeof d === 'string' ? d : Array.isArray(d) ? 'Paste up to 8,000 characters.' : 'That did not complete. Try again.')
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
    // Older browsers, or a page without clipboard permission: copy through a hidden text box instead.
    const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true })
    box.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
    document.body.append(box)
    box.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    box.remove()
    return ok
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
  // Decided by the freelancer (a phone call, their own reading), not in the client's messages.
  yours: { label: 'Added by you', text: 'text-ink', bg: 'bg-bone ring-1 ring-ink/25', dot: 'bg-ink/50' },
}

// The usual keys for a row of radio buttons: one Tab stop (the chosen one), and the arrows choose the next or the
// previous. `keys` lists only the choices that can be picked.
export const radioKeys = (keys, value, set) => (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  const n = (keys.indexOf(value) + step + keys.length) % keys.length
  set(keys[n])
  e.currentTarget.querySelectorAll('[role="radio"]:not(:disabled)')[n]?.focus()
}
