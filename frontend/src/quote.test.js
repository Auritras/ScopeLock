// Run with `npm test` (Node's own test runner, nothing to install).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byYou, countOf, linesOf, termsOf, parseMoney, money, priced, totals, quoteText, TBC, partlyText, partsLeft, whereSaid, itemsOf, sourcesFor, openPartLine, once } from './quote.js'

const field = (decision, value, sources = [], replies = []) => ({ decision, label: decision, value, sources, replies })
const bakery = [
  field('deliverable', 'Website for bakery', ['site for my bakery']),
  field('pages', 'Home, menu, about and contact', [], ['Home, menu, about and contact pages']),
  field('features', 'Online ordering; Pickup only, paid by UPI', ['with online orders'], ['Orders are pickup only, paid by UPI']),
  field('style', ''),
  field('hosting', 'Set up hosting for bakery.in', [], ['Please set up the hosting for bakery.in too']),
  field('deadline', '25 October', [], ['Need it live by 25 October']),
  field('budget', '₹22,000 max', [], ['Budget is ₹22,000 max']),
  field('content', 'Photos provided by nephew', ['My nephew will send photos']),
  field('done', ''),
  field('revisions', 'Two rounds of changes', [], ['Two rounds of changes is fine']),
]

test('counts what an answer names', () => {
  assert.equal(countOf('pages', 'Home, menu, about and contact'), 4)
  assert.equal(countOf('pages', '5 pages'), 5)
  assert.equal(countOf('pages', 'home, products, contact'), 3)
  assert.equal(countOf('concepts', 'Three concepts to start'), 3)
  assert.equal(countOf('platforms', 'Android and iPhone'), 2)
  assert.equal(countOf('volume', '12 posts a month'), 12)
  assert.equal(countOf('features', 'Booking for 3 classes'), 1) // only countable kinds are counted
  assert.equal(countOf('deliverable', 'Website for bakery'), 1)
})

test('lines come only from settled scope decisions, each with where the client said it', () => {
  const lines = linesOf(bakery, ['Website for bakery', 'Online ordering'])
  assert.deepEqual(lines.map((l) => l.text), ['Website for bakery', 'Pages: Home, menu, about and contact', 'Online ordering', 'Pickup only, paid by UPI'])
  assert.equal(lines[1].qty, 4)
  assert.equal(lines[1].unit, 'page')
  assert.deepEqual(lines[1].sources, [{ from: 'reply', quote: 'Home, menu, about and contact pages' }])
  assert.deepEqual(lines[2].sources, [{ from: 'reply', quote: 'Orders are pickup only, paid by UPI' }, { from: 'request', quote: 'with online orders' }])
  assert.ok(lines.every((l) => !l.mine)) // checklist items already in the brief are not repeated
})

test('a checklist item the user added becomes a line marked as theirs', () => {
  const lines = linesOf(bakery, ['Favicon and social preview image'])
  assert.equal(lines.at(-1).text, 'Favicon and social preview image')
  assert.equal(lines.at(-1).mine, true)
  assert.deepEqual(lines.at(-1).sources, [])
})

test('an open scope decision is not priced: it is not a line at all', () => {
  const lines = linesOf([field('deliverable', 'Logo'), field('formats', ''), field('concepts', '')])
  assert.deepEqual(lines.map((l) => l.text), ['Logo'])
})

test('terms are the settled answers word for word; an open one is To be confirmed', () => {
  const terms = termsOf(bakery)
  const by = Object.fromEntries(terms.map((t) => [t.decision, t]))
  assert.equal(by.deadline.value, '25 October')
  assert.equal(by.deadline.label, 'Delivery by')
  assert.equal(by.done.value, TBC)
  assert.equal(by.done.open, true)
  assert.equal(by.style.open, true)
  assert.equal(by.budget, undefined) // the budget is checked against the total, not written in as a term
})

test('an answer from a voice note or screenshot says so', () => {
  const f = { ...field('deadline', '25 October', [], ['Launch before Diwali', 'live by the 25th of October']), vias: ['reply', 'voice note'] }
  assert.deepEqual(termsOf([f])[0].sources[0], { from: 'voice note', quote: 'live by the 25th of October' })
})

test('a term settled by a later reply cites that reply first, not the first vague answer', () => {
  const [t] = termsOf([field('deadline', '25 October', [], ['Launch before Diwali', 'Need it live by 25 October'])])
  assert.equal(t.sources[0].quote, 'Need it live by 25 October')
})

test('budgets in the ways clients write them', () => {
  assert.deepEqual(parseMoney('₹22,000 max'), { amount: 22000, currency: '₹', cap: true })
  assert.equal(parseMoney('around 20k').amount, 20000)
  assert.equal(parseMoney('Hard budget ₹3,00,000').amount, 300000)
  assert.equal(parseMoney('about 3 lakh').amount, 300000)
  assert.equal(parseMoney('15 hazaar tak').amount, 15000)
  assert.equal(parseMoney('15 hazaar tak').cap, true)
  assert.deepEqual(parseMoney('$1,500'), { amount: 1500, currency: '$', cap: false })
  assert.equal(parseMoney('5000, actually under 3000').amount, 3000)
  assert.equal(parseMoney('2 rounds'), null)
  assert.equal(parseMoney(''), null)
})

test('money is written the way it is read', () => {
  assert.equal(money(300000), '₹3,00,000')
  assert.equal(money(1500, '$'), '$1,500')
})

test('prices, counts, rewording and removal apply; a usual rate fills an unpriced line', () => {
  const lines = linesOf(bakery)
  const out = priced(lines, {
    rate: { [lines[0].key]: 8000 },
    qty: { [lines[1].key]: 5 },
    text: { [lines[2].key]: 'Online ordering with a cart' },
    removed: [lines[3].key],
    extra: [{ key: 'x1', text: 'Logo touch-up', qty: 1, rate: 1500 }],
  }, { pages: 1500 })
  assert.deepEqual(out.map((l) => [l.text, l.qty, l.rate, l.amount]), [
    ['Website for bakery', 1, 8000, 8000],
    ['Pages: Home, menu, about and contact', 5, 1500, 7500],
    ['Online ordering with a cart', 1, 0, 0],
    ['Logo touch-up', 1, 1500, 1500],
  ])
  assert.equal(out.at(-1).mine, true)
})

test('totals, the advance, and the total against the budget', () => {
  const lines = [{ amount: 8000 }, { amount: 7500 }, { amount: 0 }]
  assert.deepEqual(totals(lines, { advance: 50, budget: { amount: 22000 } }), { total: 15500, unpriced: 1, advance: 7750, vs: -6500 })
  assert.equal(totals(lines, { budget: { amount: 12000 } }).vs, 3500)
  assert.equal(totals([], { budget: { amount: 12000 } }).vs, null) // nothing priced yet: no comparison
})

test('the quote as a message: priced lines, terms as agreed, what is still open, and a draft marker', () => {
  const lines = priced(linesOf(bakery), {}, { deliverable: 8000, pages: 1500 })
  const terms = termsOf(bakery)
  const text = quoteText({ title: 'Website for bakery', lines, terms, sums: totals(lines, { advance: 50 }), currency: '₹', advance: 50, days: 15, name: 'Riya', open: 2 })
  assert.match(text, /^Quote: Website for bakery \(draft: 2 points still to be confirmed\)/)
  assert.match(text, /2\. Pages: Home, menu, about and contact: 4 × ₹1,500 = ₹6,000/)
  assert.match(text, /3\. Online ordering: price to follow/)
  assert.match(text, /Total: ₹14,000/)
  assert.match(text, /Advance before work starts: 50% \(₹7,000\)/)
  assert.match(text, /- Delivery by: 25 October/)
  assert.match(text, /Still to confirm:\n- Look and feel\n- Accepted when/)
  assert.match(text, /Riya$/)
})

test('a value you typed is never shown as the client’s words', () => {
  const said = { decision: 'deadline', value: '25 October', client: '25 October', sources: [], replies: ['live by 25 October'] }
  const typed = { decision: 'revisions', value: 'Two rounds', client: '', sources: [], replies: [] }
  const reworded = { decision: 'done', value: 'Client signs off all pages', client: 'Client approves final pages', sources: [], replies: ['when I approve the final pages'] }
  assert.deepEqual([byYou(said), byYou(typed), byYou(reworded)], ['', 'added', 'edited'])
  const terms = Object.fromEntries(termsOf([said, typed, reworded]).map((t) => [t.decision, t]))
  assert.equal(terms.revisions.mine, true)
  assert.deepEqual(terms.revisions.sources, [])
  assert.equal(terms.done.mine, false)
  assert.equal(terms.done.sources[0].quote, 'when I approve the final pages')
})

test('a scope line you typed in is marked as yours', () => {
  const pages = { decision: 'pages', value: 'Home, about', client: '', sources: [], replies: [] }
  const [line] = linesOf([pages])
  assert.equal(line.mine, true)
  assert.deepEqual(line.sources, [])
})

test('a brief saved before this change keeps its client values', () => {
  assert.equal(byYou({ decision: 'pages', value: 'Home, menu', sources: [], replies: ['Home and menu pages'] }), '')
  assert.equal(byYou({ decision: 'budget', value: '20k', sources: [], replies: [] }), 'added')
})

test('a page list is labelled once, and an old answer in the checklist is not a line of your own', () => {
  const pages = { decision: 'pages', value: 'Pages: home, classes, about, contact', was: 'Pages: home, classes, contact', sources: [], replies: ['x'] }
  const lines = linesOf([pages], ['Pages: home, classes, contact', 'Logo files'])
  assert.deepEqual(lines.map((l) => [l.text, l.qty, !!l.mine]), [['Pages: home, classes, about, contact', 4, false], ['Logo files', 1, true]])
})


test('a partly settled answer says what was said and what is left', () => {
  assert.equal(partlyText({ said: 'Client will provide photos', open: ['text', 'logo'] }),
    'Partly settled. The client said: Client will provide photos. Still to confirm: the text and the logo.')
  assert.equal(partsLeft({ open: ['text', 'photos', 'logo'] }), 'the text, the photos and the logo')
})

test('a checklist line shows where the client said it, and a line you typed shows nothing', () => {
  const fields = [{ decision: 'platforms', value: 'Android and iPhone', client: 'Android and iPhone', replies: ['Android aur iPhone dono'], vias: ['voice note'] }]
  assert.deepEqual(whereSaid('Customer login', fields, { 'Customer login': 'Customers should log in' }), { from: 'request', quote: 'Customers should log in' })
  assert.deepEqual(whereSaid('android and iphone', fields), { from: 'voice note', quote: 'Android aur iPhone dono' })
  assert.equal(whereSaid('Admin panel', fields), null)
  const half = [{ decision: 'content', client: '', partial: { said: 'Client will provide photos', open: ['text', 'logo'] }, replies: ['photos main dunga'] }]
  assert.deepEqual(whereSaid('Client will provide photos', half), { from: 'reply', quote: 'photos main dunga' })
  const listed = [{ decision: 'features', client: 'Features: User login; Reminders; admin panel', replies: ['admin panel bhi chahiye'] }]
  assert.deepEqual(whereSaid('admin panel', listed), { from: 'reply', quote: 'admin panel bhi chahiye' })
  assert.deepEqual(whereSaid('User login', listed), { from: 'reply', quote: 'admin panel bhi chahiye' })
  assert.deepEqual(itemsOf('features', 'Features: User login; Reminders'), ['User login', 'Reminders'])
  assert.deepEqual(itemsOf('budget', 'Budget: 20k'), ['Budget: 20k'])
})

test('an answer the user kept is not priced again as a line of their own', () => {
  const fields = [{ decision: 'pages', value: 'Home, menu', client: 'Home, menu', replies: [], sources: ['home and menu'], kept: { value: 'Home, menu, gallery', quote: 'add gallery', via: 'reply' } }]
  assert.equal(linesOf(fields, ['Home, menu, gallery']).filter((l) => l.mine).length, 0)
})

test('each item of a list answer cites only the words about it', () => {
  const src = ['admin panel bhi chahiye', 'log in', 'get reminders'].map((quote) => ({ from: 'x', quote }))
  const items = ['User login', 'Reminders', 'admin panel']
  assert.deepEqual(sourcesFor('User login', items, src).map((x) => x.quote), ['log in'])
  assert.deepEqual(sourcesFor('Reminders', items, src).map((x) => x.quote), ['get reminders'])
  assert.deepEqual(sourcesFor('admin panel', items, src).map((x) => x.quote), ['admin panel bhi chahiye'])
  assert.equal(sourcesFor('Home page', ['Home page'], src).length, 3)
})

test('the open half of an answer is a checklist line, and a phrase quoted twice is cited once', () => {
  assert.equal(openPartLine({ open: ['text', 'logo'] }), 'The text and the logo: to be confirmed')
  const f = { decision: 'platforms', value: 'Android platform; iPhone platform', client: 'Android platform; iPhone platform',
    sources: ['android aur iphone dono pe', 'android aur iphone dono pe'], replies: [] }
  assert.deepEqual(linesOf([f])[0].sources, [{ from: 'request', quote: 'android aur iphone dono pe' }])
  assert.deepEqual(once(['a', 'b', 'a']), ['a', 'b'])
})
