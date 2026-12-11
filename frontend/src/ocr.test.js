import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatMessages, tidy } from './ocr.js'

// What Tesseract read from public/samples/bakery-chat-screenshot.png (975 px wide), line by line.
const SAMPLE = [
  ['R Rekha (Bakery)', 70, 43, 432, 98], ['online', 151, 102, 234, 125], ['Today', 449, 225, 526, 255],
  ['Thanks for the answers! Just a few more: is', 206, 321, 906, 350], ['20k your upper limit, and which exact date', 208, 374, 907, 412],
  ['before Diwali do you need it by?', 209, 426, 741, 464], ['10:41', 865, 480, 923, 500],
  ['Budget is £22,000 max.', 51, 566, 427, 604], ['10:52', 367, 620, 427, 640],
  ['Need it live by 25 October. For the look,', 51, 704, 705, 742], ['something like the Theobroma website.', 49, 756, 698, 794], ['10:53', 707, 813, 767, 833],
  ['It is done when | approve the final pages', 51, 896, 719, 934], ['on my phone. Orders are pickup only, paid', 49, 949, 750, 987],
  ['by UPI, on our own site. Please set up the', 50, 999, 729, 1037], ['hosting for bakery.in too.', 50, 1051, 461, 1089], ['10:55', 707, 1108, 768, 1128],
  ['Perfect, thank you! I\'ll send the quote', 209, 1191, 820, 1229], ['today.', 206, 1244, 307, 1282], ['10:57', 865, 1298, 927, 1318],
].map(([text, x0, y0, x1, y1]) => ({ text, x0, y0, x1, y1 }))

test('only the client’s side of the chat is kept, one message per bubble', () => {
  const { client, mine } = chatMessages(SAMPLE, 975)
  assert.deepEqual(client, [
    'Budget is ₹22,000 max.',
    'Need it live by 25 October. For the look, something like the Theobroma website.',
    'It is done when I approve the final pages on my phone. Orders are pickup only, paid by UPI, on our own site. Please set up the hosting for bakery.in too.',
  ])
  assert.deepEqual(mine, [
    'Thanks for the answers! Just a few more: is 20k your upper limit, and which exact date before Diwali do you need it by?',
    'Perfect, thank you! I\'ll send the quote today.',
  ])
})

test('the header, times and date markers are not messages', () => {
  const all = Object.values(chatMessages(SAMPLE, 975)).flat().join(' ')
  assert.doesNotMatch(all, /Rekha|online|10:5\d|Today/)
})

test('a screenshot of only your own messages has no client messages', () => {
  const mine = SAMPLE.filter((l) => l.x0 > 200 && l.y0 > 300)
  assert.deepEqual(chatMessages(mine, 975).client, [])
})

test('a cropped screenshot with no header still splits the two sides', () => {
  const { client } = chatMessages(SAMPLE.slice(7), 975)
  assert.equal(client.length, 3)
})

test('tidy: a time at the end goes, "|" is I, "£" before an amount is ₹', () => {
  assert.equal(tidy('Budget 15 hazaar tak 10:52 pm ✓✓'), 'Budget 15 hazaar tak')
  assert.equal(tidy('| will send photos'), 'I will send photos')
  assert.equal(tidy('Budget is £ 22,000'), 'Budget is ₹ 22,000')
  assert.equal(tidy('Bhai   website chahiye'), 'Bhai website chahiye')
})
