import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

// getConfig() reads process.env lazily: a throwaway download dir and a fake rclone
// that records its argv in $FAKE_RCLONE_LOG.
const root = await mkdtemp(path.join(tmpdir(), 'versat-cmd-'))
const rcloneLog = path.join(root, 'rclone-args.json')
const fakeRclone = path.join(root, 'fake-rclone.mjs')
await writeFile(
  fakeRclone,
  `#!${process.execPath}
import { writeFileSync } from 'node:fs'
writeFileSync(process.env.FAKE_RCLONE_LOG, JSON.stringify(process.argv.slice(2)))
`,
)
await chmod(fakeRclone, 0o755)
Object.assign(process.env, {
  API_ID: '1',
  API_HASH: 'h',
  BOT_TOKEN: '1:x',
  DOWNLOAD_DIR: root,
  RCLONE_PATH: fakeRclone,
  RCLONE_REMOTE: 'bot',
  FORWARD_TARGET: 'target_chat',
  FAKE_RCLONE_LOG: rcloneLog,
})
const { forward, formatExecOutput } = await import('../src/commands/basic.js')
const { isHttpUrl } = await import('../src/lib/links.js')
const { copyCommand } = await import('../src/transfer/rclone.js')
const { tgLinkDownload, upload } = await import('../src/transfer/telegram.js')

test.after(() => rm(root, { recursive: true, force: true }))

/** Minimal stand-in for mtcute's MessageContext. */
function fakeMsg(text, { replyText: repliedText } = {}) {
  const replies = []
  return {
    text,
    command: text.split(/\s+/).map((w, i) => (i === 0 ? w.slice(1) : w)),
    chat: { id: 1 },
    replies,
    getReplyToCalls: 0,
    async getReplyTo() {
      this.getReplyToCalls++
      return repliedText === undefined ? null : { text: repliedText }
    },
    async replyText(t) {
      replies.push(typeof t === 'string' ? t : t.text)
      return { id: replies.length }
    },
  }
}

test('/tg: the typed link wins over the replied message', async () => {
  const fetched = []
  const tg = { getMessages: async (chatId, id) => (fetched.push([chatId, id]), [null]) }
  const msg = fakeMsg('/tg https://t.me/typed/5', { replyText: 'https://t.me/replied/9' })
  await tgLinkDownload(tg, msg)
  assert.deepEqual(fetched, [['typed', 5]])
  assert.equal(msg.getReplyToCalls, 0)
})

test('/tg: falls back to the replied message when there is no argument', async () => {
  const fetched = []
  const tg = { getMessages: async (chatId, id) => (fetched.push([chatId, id]), [null]) }
  await tgLinkDownload(tg, fakeMsg('/tg', { replyText: 'https://t.me/replied/9' }))
  assert.deepEqual(fetched, [['replied', 9]])
})

test('/forward: the typed links win over the replied message, with reply fallback', async () => {
  const forwarded = []
  const tg = { forwardMessagesById: async (p) => forwarded.push([p.fromChatId, ...p.messages, p.toChatId]) }
  await forward(tg, fakeMsg('/f https://t.me/typed/5', { replyText: 'https://t.me/replied/9' }))
  assert.deepEqual(forwarded, [['typed', 5, 'target_chat']])

  forwarded.length = 0
  await forward(tg, fakeMsg('/f', { replyText: 'https://t.me/replied/9\nhttps://t.me/replied/10' }))
  assert.deepEqual(forwarded, [
    ['replied', 9, 'target_chat'],
    ['replied', 10, 'target_chat'],
  ])
})

const noPosixExec = process.platform === 'win32' ? 'fake rclone script needs a shebang' : false

test('/rc converts jackdrive index links like /dl does', { skip: noPosixExec }, async () => {
  const prefix = 'https://jackdrive038.workers.dev/0:/abcdefg' // the 43-character index prefix
  const tg = { deleteMessages: async () => {} }
  await copyCommand(tg, fakeMsg(`/rc ${prefix}Movies/My%20Film/`))
  assert.deepEqual(JSON.parse(await readFile(rcloneLog, 'utf8')), ['copy', '--', 'bot:Movies/My Film', 'bot:My Film'])
})

test('/rc still converts alchemist links and passes raw rclone paths through', { skip: noPosixExec }, async () => {
  const tg = { deleteMessages: async () => {} }
  const prefix = 'https://alchemist.cyou/'.padEnd(69, 'x')
  await copyCommand(tg, fakeMsg(`/rc ${prefix}remote/Dir/a.mkv`))
  assert.deepEqual(JSON.parse(await readFile(rcloneLog, 'utf8')), ['copy', '--', 'remote:Dir/a.mkv', 'bot:a.mkv'])
  await copyCommand(tg, fakeMsg('/rc gd:folder/file'))
  assert.deepEqual(JSON.parse(await readFile(rcloneLog, 'utf8')), ['copy', '--', 'gd:folder/file', 'bot:file'])
})

test('isHttpUrl accepts only parseable http(s) URLs', () => {
  assert.equal(isHttpUrl('https://example.com/a'), true)
  assert.equal(isHttpUrl('HTTP://example.com'), true)
  assert.equal(isHttpUrl('httpdocs/file.txt'), false)
  assert.equal(isHttpUrl('http-notes.txt'), false)
  assert.equal(isHttpUrl('https//missing-colon'), false)
  assert.equal(isHttpUrl('ftp://example.com/a'), false)
  assert.equal(isHttpUrl(''), false)
})

test('/up treats an "http..." local path as a path, not a URL', async () => {
  const msg = fakeMsg('/up httpdocs/missing.txt')
  await upload({}, msg)
  assert.deepEqual(msg.replies, ['Path not found: httpdocs/missing.txt'])
})

test('/exec output shows stdout then labelled stderr', () => {
  assert.equal(formatExecOutput({ code: 0, stdout: 'out\n', stderr: 'warn\n' }), 'out\n\nstderr:\nwarn')
  assert.equal(formatExecOutput({ code: 0, stdout: 'out\n', stderr: '' }), 'out')
  assert.equal(formatExecOutput({ code: 0, stdout: '', stderr: 'only err' }), 'stderr:\nonly err')
})

test('/exec output includes a non-zero exit code', () => {
  assert.equal(formatExecOutput({ code: 2, stdout: 'out', stderr: 'boom' }), 'out\n\nstderr:\nboom\n\n[exit code 2]')
  assert.equal(formatExecOutput({ code: 1, signal: 'SIGKILL', stdout: '', stderr: '' }), 'No Output (exit code 1 (SIGKILL))')
  assert.equal(formatExecOutput({ code: 3, stdout: ' ', stderr: '' }), 'No Output (exit code 3)')
  assert.equal(formatExecOutput({ code: 0, stdout: '', stderr: '' }), 'No Output')
})
