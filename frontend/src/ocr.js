// Chat screenshots to text, in the browser: Tesseract.js reads the image on the user's own device, so a screenshot
// (names, numbers, other chats) is never uploaded. Only the reading engine and its language files are downloaded,
// from the free jsDelivr CDN, the first time.
//
// A chat screenshot holds both sides of the conversation. ScopeLock quotes only the client, so lines are split by
// where they sit: the other person's bubbles start at the left edge, your own are pushed to the right. What is not a
// message (times, "Today", "online", "last seen") is dropped. The user checks the result before it is read.

const TIME = /\s*\b\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?)?\s*[✓✔√]*\s*$/i
const NOT_A_MESSAGE = /^(?:today|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}[/ .-]\w+[/ .-]\d{2,4}|\d{1,2} \w+ \d{4}|messages and calls are end-to-end encrypted.*|[✓✔√]+)$/i

const STATUS = /^(?:online|typing…?|typing\.*|last seen.*)$/i

// Tidy one line as read: the time stamp at its end goes. Two things the English reader gets wrong in chats are put
// right: a lone "|" is the word "I", and "£" before an amount is "₹", a sign it does not know. The user still checks
// the text before it is read.
export function tidy(text) {
  return text.replace(/(^|\s)\|(?=\s|$)/g, '$1I').replace(/£(?=\s?\d)/g, '₹').replace(TIME, '').replace(/\s+/g, ' ').trim()
}

// The lines, sorted into the client's messages and yours. `lines`: [{ text, x0, y0, x1, y1 }] in image pixels.
export function chatMessages(lines, width) {
  const kept = lines
    .map((l) => ({ ...l, text: tidy(l.text) }))
    .filter((l) => l.text && l.text.length > 1 && !NOT_A_MESSAGE.test(l.text))
    .sort((a, b) => a.y0 - b.y0)
  // A screenshot from the top of the chat has a header bar: the contact's name, then "online" or "last seen". Both,
  // and anything above them, are left out.
  const status = kept.findIndex((l) => STATUS.test(l.text))
  if (status !== -1 && status < 3) kept.splice(0, status + 1)
  if (!kept.length) return { client: [], mine: [] }
  // The left edge of the chat: where the leftmost message line starts. If even that is far from the edge, every
  // message here is yours (pushed right), and none is the client's.
  const edge = Math.min(...kept.map((l) => l.x0))
  const theirs = (l) => edge < width * 0.16 && l.x0 < edge + width * 0.06
  const out = { client: [], mine: [] }
  let last = null
  for (const l of kept) {
    // Yours start well right of the client's edge, even the short last line of a long message.
    const side = theirs(l) ? 'client' : l.x0 > edge + width * 0.1 ? 'mine' : null
    if (!side) { last = null; continue }   // centred text: a date or a notice, not a message
    const height = l.y1 - l.y0
    if (last && last.side === side && l.y0 - last.y1 < height * 0.9) last.parts.push(l.text)
    else { last = { side, parts: [l.text] }; out[side].push(last) }
    last.y1 = l.y1
  }
  return { client: out.client.map((m) => m.parts.join(' ')), mine: out.mine.map((m) => m.parts.join(' ')) }
}

// Read a screenshot. `hindi`: also read Devanagari (a larger download, so only when asked for).
export async function readScreenshot(file, { hindi = false, onProgress = () => {} } = {}) {
  const [{ createWorker }, bitmap] = await Promise.all([import('tesseract.js'), createImageBitmap(file)])
  const width = bitmap.width
  bitmap.close?.()
  const worker = await createWorker(hindi ? ['eng', 'hin'] : ['eng'], 1, {
    logger: (m) => m.status === 'recognizing text' ? onProgress(Math.round(m.progress * 100)) : onProgress(null, m.status),
  })
  try {
    const { data } = await worker.recognize(file, {}, { blocks: true })
    const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
      .map((l) => ({ text: l.text, x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1, confidence: l.confidence }))
    return { ...chatMessages(lines, width), lines: lines.length }
  } finally {
    await worker.terminate()
  }
}
