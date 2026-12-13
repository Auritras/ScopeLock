// Run with `npm test`. The Word file is built for real and opened, to check what a freelancer would see in it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { briefRows, briefDocx } from './docx.js'
import { TBC } from './quote.js'

const field = (decision, value, sources = [], replies = [], more = {}) => ({ decision, label: decision, value, sources, replies, ...more })
const fields = [
  field('deliverable', 'Website for bakery', ['site for my bakery']),
  field('pages', 'Home, menu, about and contact', [], ['Home, menu, about and contact pages'], { client: 'Home, menu, about and contact', vias: ['voice note'] }),
  field('deadline', '', ['ASAP']),
  field('budget', '25,000', [], [], { client: undefined, added: true }),
]

test('each row has the value or To be confirmed, and where the client said it', () => {
  const rows = briefRows(fields)
  assert.equal(rows[0].value, 'Website for bakery')
  assert.deepEqual(rows[0].notes, ['Client’s request: “site for my bakery”'])
  assert.ok(rows[1].notes.includes('Client’s voice note: “Home, menu, about and contact pages”'))
  assert.equal(rows[2].value, TBC)
  assert.ok(rows[2].open)
  assert.deepEqual(rows[2].notes, ['Client’s request: “ASAP”, not settled yet'])
})

test('the .docx opens and holds the brief, the open lines and sign-off', async () => {
  const out = await briefDocx({ title: 'Website for a bakery', label: 'Website', date: '14 December 2026', fields,
    checklist: ['Home page'], questions: ['By what date do you need it?'], request: 'Need a site for my bakery, ASAP', replies: ['Budget 25k'] })
  const bytes = out instanceof Uint8Array ? out : new Uint8Array(await out.arrayBuffer())
  const xml = strFromU8(unzipSync(bytes)['word/document.xml'])
  for (const s of ['Website for a bakery', 'Website for bakery', TBC, 'By what date do you need it?', 'Need a site for my bakery, ASAP',
    'Home page', 'Client: ', 'Freelancer: ', '1 to be confirmed']) {
    assert.ok(xml.includes(s), s)
  }
})
