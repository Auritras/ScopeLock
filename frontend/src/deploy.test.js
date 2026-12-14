// What the live site must send and serve (see vercel.json, index.html, public/). The headers only take effect on
// Vercel, so this guards the config; `curl -I https://scope-lock-beta.vercel.app` checks the deployed site.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const here = (p) => new URL(`../${p}`, import.meta.url)

test('every page is sent with the security headers', () => {
  const rules = JSON.parse(readFileSync(here('vercel.json'), 'utf8')).headers
  const all = rules.find((r) => r.source === '/(.*)')
  assert.ok(all, 'a rule for every path')
  const h = Object.fromEntries(all.headers.map(({ key, value }) => [key.toLowerCase(), value]))
  assert.equal(h['x-frame-options'], 'DENY')
  assert.match(h['content-security-policy'], /frame-ancestors 'none'/)
  assert.equal(h['referrer-policy'], 'strict-origin-when-cross-origin')
  assert.match(h['permissions-policy'], /camera=\(\)/)
  assert.match(h['permissions-policy'], /microphone=\(\)/)   // voice notes are uploaded files, never recorded here
  assert.equal(h['x-content-type-options'], 'nosniff')
})

test('the page names its canonical address, and robots.txt exists', () => {
  assert.match(readFileSync(here('index.html'), 'utf8'), /<link rel="canonical" href="https:\/\/scope-lock-beta\.vercel\.app\/" \/>/)
  assert.ok(existsSync(here('public/robots.txt')))
  assert.match(readFileSync(here('public/robots.txt'), 'utf8'), /^User-agent: \*/m)
})
