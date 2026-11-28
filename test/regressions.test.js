import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { isIndexUrl } from '../src/transfer/rclone.js'
import { downloadDrive } from '../src/transfer/gdrive.js'
import { sortPartNames } from '../src/transfer/telegram.js'

test('sortPartNames orders RAR volumes numerically, not alphabetically', () => {
  const names = ['x.part10.rar', 'x.part2.rar', 'x.part1.rar', 'x.part3.rar']
  assert.deepEqual(sortPartNames(names), ['x.part1.rar', 'x.part2.rar', 'x.part3.rar', 'x.part10.rar'])
  assert.deepEqual(names[0], 'x.part10.rar', 'input array is not mutated')
})

test('isIndexUrl matches index hosts by hostname only', () => {
  assert.equal(isIndexUrl('https://alchemist.cyou/remote/x'), true)
  assert.equal(isIndexUrl('https://www.alchemist.cyou/remote/x'), true)
  assert.equal(isIndexUrl('https://jackdrive038.workers.dev/0:/x'), true)
  assert.equal(isIndexUrl('https://example.com/?x=alchemist.cyou'), false)
  assert.equal(isIndexUrl('https://evil-alchemist.cyou/x'), false)
  assert.equal(isIndexUrl('not a url'), false)
})

test('a Drive page with no confirm token reports the refusal instead of a stream error', async (t) => {
  t.after(() => mock.restoreAll())
  mock.method(globalThis, 'fetch', async () =>
    new Response('<html><body>Access denied</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    }),
  )
  await assert.rejects(
    downloadDrive('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view', 'downloads'),
    /refused the download/,
  )
})
