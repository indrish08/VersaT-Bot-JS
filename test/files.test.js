import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { mock, test } from 'node:test'
import { numberedName, reserveFreePath } from '../src/lib/files.js'

// getConfig() reads process.env lazily: a throwaway download dir and a fake rclone.
const root = await mkdtemp(path.join(tmpdir(), 'versat-files-'))
const downloadDir = path.join(root, 'downloads')
const fakeRclone = path.join(root, 'fake-rclone.mjs')
// `rclone copy -- <src> <dest>`: create <dest> and record the call in it
await writeFile(
  fakeRclone,
  `#!${process.execPath}
import { mkdirSync, writeFileSync } from 'node:fs'
const [, , ...args] = process.argv
const dest = args.at(-1)
mkdirSync(dest, { recursive: true })
writeFileSync(dest + '/args.json', JSON.stringify(args))
`,
)
await chmod(fakeRclone, 0o755)
Object.assign(process.env, {
  API_ID: '1',
  API_HASH: 'h',
  BOT_TOKEN: '1:x',
  DOWNLOAD_DIR: downloadDir,
  RCLONE_PATH: fakeRclone,
  RCLONE_REMOTE: 'bot',
  GDRIVE_REMOTE: 'gd',
})
await mkdir(downloadDir)
const { downloadDirect } = await import('../src/transfer/direct.js')
const { downloadDrive } = await import('../src/transfer/gdrive.js')
const { downloadRclone } = await import('../src/transfer/rclone.js')
const { downloadTelegramMedia } = await import('../src/transfer/telegram.js')

test.after(() => rm(root, { recursive: true, force: true }))

async function freshDir(t) {
  const dir = await mkdtemp(path.join(root, 'case-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('numberedName inserts the counter before the extension', () => {
  assert.equal(numberedName('video.mp4', 1), 'video (1).mp4')
  assert.equal(numberedName('video.mp4', 2), 'video (2).mp4')
  assert.equal(numberedName('README', 1), 'README (1)')
  assert.equal(numberedName('.env', 1), '.env (1)')
})

test('reserveFreePath skips existing files, .part files and live reservations', async (t) => {
  const dir = await freshDir(t)
  await writeFile(path.join(dir, 'video.mp4'), 'x')
  await writeFile(path.join(dir, 'video (1).mp4.part'), 'x')

  const a = reserveFreePath(dir, 'video.mp4')
  const b = reserveFreePath(dir, 'video.mp4')
  assert.equal(a.path, path.join(dir, 'video (2).mp4'))
  assert.equal(b.path, path.join(dir, 'video (3).mp4'))

  a.release()
  assert.equal(reserveFreePath(dir, 'video.mp4').path, path.join(dir, 'video (2).mp4'))
  assert.equal(reserveFreePath(dir, 'other.mp4').path, path.join(dir, 'other.mp4'))
})

/** fetch mock that serves "body <n>" under a fixed filename. */
function serveFile(name) {
  let n = 0
  return async () => {
    const body = `body ${++n}`
    return new Response(body, {
      status: 200,
      headers: { 'content-disposition': `attachment; filename="${name}"`, 'content-type': 'application/octet-stream' },
    })
  }
}

test('direct downloads with the same name do not overwrite each other', async (t) => {
  t.after(() => mock.restoreAll())
  const dir = await freshDir(t)
  mock.method(globalThis, 'fetch', serveFile('video.mp4'))
  const first = await downloadDirect('https://example.com/a', dir)
  const second = await downloadDirect('https://example.com/b', dir)
  assert.equal(first, path.join(dir, 'video.mp4'))
  assert.equal(second, path.join(dir, 'video (1).mp4'))
  assert.equal(await readFile(first, 'utf8'), 'body 1')
  assert.equal(await readFile(second, 'utf8'), 'body 2')
})

test('concurrent direct downloads with the same name get separate files and .part files', async (t) => {
  t.after(() => mock.restoreAll())
  const dir = await freshDir(t)
  mock.method(globalThis, 'fetch', serveFile('same.bin'))
  const paths = await Promise.all([1, 2, 3].map((i) => downloadDirect(`https://example.com/${i}`, dir)))
  assert.equal(new Set(paths).size, 3)
  assert.deepEqual((await readdir(dir)).sort(), ['same (1).bin', 'same (2).bin', 'same.bin'])
  const bodies = await Promise.all(paths.map((p) => readFile(p, 'utf8')))
  assert.deepEqual(bodies.sort(), ['body 1', 'body 2', 'body 3'])
})

test('Google Drive file downloads pick a free name', async (t) => {
  t.after(() => mock.restoreAll())
  const dir = await freshDir(t)
  await writeFile(path.join(dir, 'doc.pdf'), 'old')
  mock.method(globalThis, 'fetch', serveFile('doc.pdf'))
  const dest = await downloadDrive('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view', dir)
  assert.equal(dest, path.join(dir, 'doc (1).pdf'))
  assert.equal(await readFile(path.join(dir, 'doc.pdf'), 'utf8'), 'old')
})

const noPosixExec = process.platform === 'win32' ? 'fake rclone script needs a shebang' : false

test('Google Drive folder downloads pick a free folder name', { skip: noPosixExec }, async (t) => {
  t.after(() => mock.restoreAll())
  const dir = await freshDir(t)
  await mkdir(path.join(dir, 'My Folder'))
  mock.method(globalThis, 'fetch', async () => new Response('<title>My Folder - Google Drive</title>'))
  const dest = await downloadDrive('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345', dir)
  assert.equal(dest, path.join(dir, 'My Folder (1)'))
  const args = JSON.parse(await readFile(path.join(dest, 'args.json'), 'utf8'))
  assert.deepEqual(args, ['copy', '--', 'gd,root_folder_id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345:', dest])
})

test('rclone downloads pick a free name, also when run concurrently', { skip: noPosixExec }, async (t) => {
  const dir = await freshDir(t)
  await mkdir(path.join(dir, 'Film'))
  const [a, b] = await Promise.all([downloadRclone('bot:Movies/Film', dir), downloadRclone('bot:Other/Film', dir)])
  assert.deepEqual([a, b], [path.join(dir, 'Film (1)'), path.join(dir, 'Film (2)')])
})

test('Telegram downloads pick a free name and concurrent ones never share a .part', async () => {
  await writeFile(path.join(downloadDir, 'clip.mp4'), 'old')
  const parts = []
  let release
  const gate = new Promise((r) => (release = r))
  const tg = {
    editMessage: async () => {},
    async downloadToFile(filename) {
      parts.push(filename)
      await writeFile(filename, filename)
      await gate // both downloads are in flight at once
    },
  }
  const media = { fileName: 'clip.mp4', fileSize: 1 }
  const both = Promise.all([downloadTelegramMedia(tg, media, {}), downloadTelegramMedia(tg, media, {})])
  await new Promise((r) => setImmediate(r))
  release()
  const [a, b] = await both
  assert.equal(new Set(parts).size, 2, `shared .part: ${parts}`)
  assert.deepEqual([a, b], [path.join(downloadDir, 'clip (1).mp4'), path.join(downloadDir, 'clip (2).mp4')])
  assert.equal(await readFile(path.join(downloadDir, 'clip.mp4'), 'utf8'), 'old')
})
