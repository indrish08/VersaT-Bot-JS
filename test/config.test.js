import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig, parseIdList } from '../src/config.js'

const base = { API_ID: '12345', API_HASH: 'hash', BOT_TOKEN: '1:abc' }

test('parseIdList', () => {
  assert.deepEqual(parseIdList('1118476751, -1001956807784'), [1118476751, -1001956807784])
  assert.deepEqual(parseIdList(' '), [])
  assert.deepEqual(parseIdList(undefined), [])
  assert.throws(() => parseIdList('12,abc'), /not a numeric/)
})

test('loadConfig applies defaults', () => {
  const c = loadConfig(base)
  assert.equal(c.apiId, 12345)
  assert.equal(c.splitSize, 2097152000)
  assert.equal(c.rcloneRemote, 'bot')
  assert.equal(c.forwardTarget, 'tg_premium_today')
  assert.deepEqual(c.allowedIds, [])
  assert.ok(c.downloadDir.endsWith('downloads'))
})

test('loadConfig lists every problem at once', () => {
  assert.throws(
    () => loadConfig({ API_ID: 'x', ALLOWED_IDS: 'me', SPLIT_SIZE: '-1' }),
    (err) =>
      /API_HASH is required/.test(err.message) &&
      /BOT_TOKEN is required/.test(err.message) &&
      /API_ID must be an integer/.test(err.message) &&
      /ALLOWED_IDS/.test(err.message) &&
      /SPLIT_SIZE/.test(err.message),
  )
})

test('loadConfig parses ID lists and split size', () => {
  const c = loadConfig({ ...base, ALLOWED_IDS: '1,2', NOTIFY_IDS: '-100123', SPLIT_SIZE: '5000000' })
  assert.deepEqual(c.allowedIds, [1, 2])
  assert.deepEqual(c.notifyIds, [-100123])
  assert.equal(c.splitSize, 5000000)
})

test('loadConfig parses and validates OWNER_IDS', () => {
  assert.deepEqual(loadConfig(base).ownerIds, [])
  assert.deepEqual(loadConfig({ ...base, OWNER_IDS: '111, 222' }).ownerIds, [111, 222])
  assert.throws(() => loadConfig({ ...base, OWNER_IDS: '111,abc' }), /OWNER_IDS: "abc" is not a numeric/)
  assert.throws(() => loadConfig({ ...base, OWNER_IDS: '-1001956807784' }), /OWNER_IDS: "-1001956807784" is a chat ID/)
})
