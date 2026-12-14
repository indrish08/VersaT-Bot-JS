import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

// getConfig() reads process.env lazily; point it at a throwaway download dir.
const downloadDir = await mkdtemp(path.join(tmpdir(), 'versat-tg-'))
Object.assign(process.env, { API_ID: '1', API_HASH: 'h', BOT_TOKEN: '1:x', DOWNLOAD_DIR: downloadDir })
const { downloadTelegramMedia } = await import('../src/transfer/telegram.js')

test.after(() => rm(downloadDir, { recursive: true, force: true }))

/** Fake client whose downloadToFile writes `content`, then optionally fails. */
function fakeTg({ content = 'data', fail = false } = {}) {
  const calls = []
  return {
    calls,
    editMessage: async () => {},
    async downloadToFile(filename) {
      calls.push(filename)
      await writeFile(filename, content)
      if (fail) throw new Error('connection lost')
    },
  }
}

test('a failed Telegram download leaves neither the final file nor a .part', async () => {
  const tg = fakeTg({ content: 'trunc', fail: true })
  const media = { fileName: 'broken.bin', fileSize: 100 }
  await assert.rejects(downloadTelegramMedia(tg, media, {}), /connection lost/)
  assert.ok(tg.calls[0].endsWith('.part'), 'downloads into a .part file')
  const names = await readdir(downloadDir)
  assert.ok(!names.some((n) => n.startsWith('broken.bin')), `left behind: ${names}`)
})

test('a successful Telegram download is renamed from .part to the final name', async () => {
  const tg = fakeTg({ content: 'complete' })
  const dest = await downloadTelegramMedia(tg, { fileName: 'ok.bin', fileSize: 8 }, {})
  assert.equal(dest, path.join(downloadDir, 'ok.bin'))
  assert.equal(tg.calls[0], `${dest}.part`)
  assert.equal(await readFile(dest, 'utf8'), 'complete')
  assert.ok(!(await readdir(downloadDir)).includes('ok.bin.part'))
})
