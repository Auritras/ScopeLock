// What the red pen marks while the request is still being typed. A copy of the server's list of vague words
// (backend/app/engine/knowledge.py, VAGUE), word: the decision it is about. backend/tests/test_vague_sync.py fails
// if the two lists drift apart. The review itself still runs on the server; this is only a first look.
const WORDS = {
  'modern': 'style', 'simple': 'features', 'clean': 'style', 'minimal': 'style', 'premium': 'style',
  'professional': 'style', 'attractive': 'style', 'catchy': 'style', 'unique': 'style', 'nice': 'style',
  'beautiful': 'style', 'user-friendly': 'features', 'user friendly': 'features', 'responsive': 'features',
  'quickly': 'deadline', 'quick': 'deadline', 'asap': 'deadline', 'urgent': 'deadline', 'soon': 'deadline',
  'fast': 'deadline', 'jaldi': 'deadline', 'जल्दी': 'deadline', 'cheap': 'budget', 'affordable': 'budget', 'low budget': 'budget',
  'sasta': 'budget', 'सस्ता': 'budget', 'reasonable': 'budget', 'not too expensive': 'budget', 'inexpensive': 'budget', 'budget-friendly': 'budget', 'some pages': 'pages', 'a few pages': 'pages', 'few pages': 'pages',
  'basic': 'features', 'etc': 'features', 'and so on': 'features', 'something like': 'style', 'best': 'done',
  'perfect': 'done', 'high quality': 'done', 'badhiya': 'style', 'badiya': 'style', 'acha sa': 'style', 'achha sa': 'style', 'accha sa': 'style', 'acha design': 'style', 'achha design': 'style', 'accha design': 'style', 'acha look': 'style', 'achha look': 'style', 'sundar': 'style', 'अच्छा': 'style', 'बढ़िया': 'style',
}

// The margin note the red pen writes for each kind of vague word.
const NOTE = {
  style: 'like what? ask for 2 examples',
  features: 'list exactly what is in',
  deadline: 'which date?',
  budget: 'what figure?',
  pages: 'which pages?',
  done: 'how will they judge it?',
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const RE = new RegExp(`(?<![\\w-])(${Object.keys(WORDS).sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\w-])`, 'gi')

// A site or brand to follow, as the review counts one: "like Theobroma", "smilebright.com", a link.
const EXAMPLE = /https?:\/\/|www\.|\b[\w-]+\.(?:com|in|co\.uk|co\.in|org|net|io|co|app|store|shop)\b|\b(?:like|similar to|jaise)\s+(?:the\s+|a\s+)?[A-Z][\w.'-]+/

// [{ word, start, end, note }], in order, never overlapping (the longest phrase wins). With an example to follow,
// the look is answered, so its words ("clean", "something like") are not flagged.
export function vagueMarks(text) {
  const shown = EXAMPLE.test(text)
  return [...text.matchAll(RE)].filter((m) => !(shown && WORDS[m[0].toLowerCase()] === 'style')).map((m) => ({
    word: m[0], start: m.index, end: m.index + m[0].length, note: NOTE[WORDS[m[0].toLowerCase()]],
  }))
}

// Three things a quote needs that are easy to spot in the text. Each is a hint, not the review.
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*'
export const PREFLIGHT = [
  ['A budget figure', /(?:₹|rs\.?|inr|\$|€|£)\s?\d|\d+(?:[.,]\d+)?\s?(?:k|lakh|lakhs|thousand|rupees|dollars|usd)\b|budget\D{0,15}\d/i],
  ['A date', new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b|\\b${MONTH}\\s+\\d{1,2}\\b|\\b\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?\\b|\\bin\\s+\\d+\\s+(?:days?|weeks?|months?)\\b|\\b(?:by|before|till|until)\\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\\s+\\w+|end of|diwali|holi|eid|christmas|new year)`, 'i')],
  ['An example to follow', EXAMPLE],
]
