import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changesOf, effectOf, keepEarlier, takeChange } from './changes.js'
import { swapItems } from './quote.js'

const answer = (decision, status, value, was, quote = value) => ({ decision, label: decision, status, value, was, quote })
const rounds = [
  { reply: 'r1', result: { answers: [answer('pages', 'changed', 'Home, menu, about, contact', 'Home, menu', 'add about and contact too'), answer('budget', 'answered', '20k', '')] } },
  { reply: 'r2', via: { kind: 'voice note' }, result: { answers: [answer('deadline', 'changed', '15 March', '15 February', 'make it 15 March'), answer('pages', 'changed', 'Home, menu, about', 'Home, menu, about, contact', 'drop contact')] } },
  { reply: 'r3', result: { answers: [answer('revisions', 'unclear', '', 'Two rounds', 'as many as needed')] } },
]

test('every change across the replies, and only the latest can be decided', () => {
  const list = changesOf(rounds, { '1:deadline': 'accepted' })
  assert.deepEqual(list.map((c) => [c.id, c.call]), [['0:pages', 'replaced'], ['1:deadline', 'accepted'], ['1:pages', 'pending'], ['2:revisions', 'pending']])
  assert.equal(list[1].via, 'voice note')
  assert.equal(list[3].after, '') // reopened by a vague answer
})

test('what a change does to the quote: lines, terms and the total', () => {
  const fields = [
    { decision: 'pages', value: 'Home, menu, about', sources: [], replies: ['x'] },
    { decision: 'deadline', value: '15 March', sources: [], replies: ['x'] },
  ]
  const [, deadline, pages] = changesOf(rounds)
  const p = effectOf(pages, fields, [], {}, { pages: 1000 })
  assert.deepEqual([p.added, p.removed, p.delta], [['Pages: Home, menu, about'], ['Pages: Home, menu, about, contact'], -1000])
  const d = effectOf(deadline, fields)
  assert.deepEqual(d.terms, { label: 'Delivery by', from: '15 February', to: '15 March' })
  assert.deepEqual([d.added, d.removed, d.delta], [[], [], 0])
})

test('keeping the earlier answer, and taking the change back', () => {
  const fields = [{ decision: 'revisions', value: '', client: '', status: 'unclear', sources: [], replies: ['two rounds is fine', 'as many as needed'], vias: ['reply', 'reply'] }]
  const change = changesOf(rounds)[3]
  const kept = keepEarlier(fields, change)
  assert.deepEqual([kept[0].value, kept[0].status, kept[0].kept.value, kept[0].replies], ['Two rounds', 'confirmed', 'something vaguer', ['two rounds is fine']])
  // keeping it twice changes nothing
  assert.deepEqual(keepEarlier(kept, change)[0].replies, ['two rounds is fine'])
  const back = takeChange(kept, change)
  assert.deepEqual([back[0].value, back[0].status, 'kept' in back[0], back[0].replies], ['', 'unclear', false, ['two rounds is fine', 'as many as needed']])
})

test('a change that adds a feature adds its line, and keeping the earlier answer takes it off the checklist', () => {
  const fields = [{ decision: 'features', label: 'What it must do', value: 'User login; Reminders; admin panel', client: 'User login; Reminders; admin panel',
    sources: ['log in'], replies: ['admin panel bhi chahiye'], vias: ['reply'] }]
  const checklist = ['User login', 'Reminders', 'admin panel']
  const change = { decision: 'features', before: 'User login; Reminders', after: 'Features: User login; Reminders; admin panel', quote: 'admin panel bhi chahiye' }
  assert.deepEqual(effectOf(change, fields, checklist).added, ['admin panel'])
  assert.deepEqual(swapItems(checklist, 'features', change.after, change.before), ['User login', 'Reminders'])
  assert.deepEqual(swapItems(['User login', 'My own line'], 'features', 'User login', 'User login; Payments'), ['User login', 'My own line', 'Payments'])
  assert.deepEqual(swapItems(['Budget line'], 'budget', '20k', '30k'), ['Budget line'])
})
