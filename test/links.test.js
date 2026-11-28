import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractTmeLinks, parseTmeLink } from '../src/lib/links.js'

test('parseTmeLink: public channel link', () => {
  assert.deepEqual(parseTmeLink('https://t.me/somechannel/123'), { chatId: 'somechannel', messageId: 123 })
  assert.deepEqual(parseTmeLink('https://t.me/somechannel/123?single'), { chatId: 'somechannel', messageId: 123 })
})

test('parseTmeLink: private /c/ link becomes a -100 chat id', () => {
  assert.deepEqual(parseTmeLink('https://t.me/c/1956807784/45'), { chatId: -1001956807784, messageId: 45 })
  assert.deepEqual(parseTmeLink('https://t.me/c/1956807784/7/45'), { chatId: -1001956807784, messageId: 45 })
})

test('parseTmeLink: rejects non-links', () => {
  assert.equal(parseTmeLink('hello'), null)
  assert.equal(parseTmeLink('https://example.com/a/1'), null)
  assert.equal(parseTmeLink('https://t.me/channel'), null)
  assert.equal(parseTmeLink('https://t.me/channel/abc'), null)
  assert.equal(parseTmeLink(''), null)
})

test('extractTmeLinks: one link per line, ignoring other text', () => {
  const text = 'check these\nhttps://t.me/a/1\n  https://t.me/c/123/2\nnot a link\nhttps://example.com/x/3'
  assert.deepEqual(extractTmeLinks(text), [
    { chatId: 'a', messageId: 1 },
    { chatId: -100123, messageId: 2 },
  ])
})
