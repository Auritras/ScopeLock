// The client link: the agreed points and the questions, packed into the link itself (after the #, which browsers never
// send to a server). Nothing is stored anywhere: the link is the only copy.

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}

export async function encodeShare(data) {
  const json = new TextEncoder().encode(JSON.stringify(data))
  if (typeof CompressionStream === 'undefined') return `j.${b64url(json)}`
  return `z.${b64url(await pipe(json, new CompressionStream('deflate-raw')))}`
}

export async function decodeShare(code) {
  const [kind, body] = [code.slice(0, 2), code.slice(2)]
  let bytes = unb64url(body)
  if (kind === 'z.') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'))
  else if (kind !== 'j.') throw new Error('unknown link')
  const data = JSON.parse(new TextDecoder().decode(bytes))
  if (data?.v !== 1 || !Array.isArray(data.q)) throw new Error('unknown link')
  return data
}

// { v, p: project label, a: [[label, value]] agreed so far, q: [[label, question]], n?: the freelancer's name }
export async function clientLink({ project, agreed, questions, name = '' }) {
  const code = await encodeShare({ v: 1, p: project, a: agreed, q: questions, ...(name ? { n: name.slice(0, 60) } : {}) })
  return `${location.origin}/#c=${code}`
}

export const shareCode = () => (location.hash.startsWith('#c=') ? location.hash.slice(3) : null)

// The client's answers as one message, one "Topic: answer" line each, so ScopeLock can read it back in.
export function answersMessage(project, questions, answers) {
  const lines = questions.map(([label], i) => [label, (answers[i] || '').trim()]).filter(([, a]) => a)
  const extra = (answers.extra || '').trim()
  if (extra) lines.push(['Also', extra])
  return `Here are my answers about the ${project.toLowerCase()} project:\n\n${lines.map(([l, a]) => `${l}: ${a.replace(/\s*\n\s*/g, ' ')}`).join('\n')}`
}
