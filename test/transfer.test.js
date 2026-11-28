import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nameFromUrl } from '../src/transfer/direct.js'
import { extractDriveId, isDriveFolder } from '../src/transfer/gdrive.js'
import { pathFromAlchemist, pathFromJackIndex, rcloneBasename, toRclonePath, unquote } from '../src/transfer/rclone.js'

test('extractDriveId handles file, open?id and folder links', () => {
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'
  assert.equal(extractDriveId(`https://drive.google.com/file/d/${id}/view?usp=sharing`), id)
  assert.equal(extractDriveId(`https://drive.google.com/open?id=${id}`), id)
  assert.equal(extractDriveId(`https://drive.google.com/uc?export=download&id=${id}`), id)
  assert.equal(extractDriveId(`https://drive.google.com/drive/folders/${id}?usp=sharing`), id)
  assert.equal(extractDriveId('https://drive.google.com/'), null)
})

test('isDriveFolder', () => {
  assert.equal(isDriveFolder('https://drive.google.com/drive/folders/abc'), true)
  assert.equal(isDriveFolder('https://drive.google.com/file/d/abc/view'), false)
})

test('unquote is lenient like urllib.parse.unquote', () => {
  assert.equal(unquote('a%20b'), 'a b')
  assert.equal(unquote('100%'), '100%')
  assert.equal(unquote('bad%zz%20ok'), 'bad%zz ok')
})

test('pathFromJackIndex strips the 43-char prefix and the trailing slash', () => {
  const prefix = 'https://jackdrive038.workers.dev/0:/abcdefg' // exactly 43 characters
  assert.equal(prefix.length, 43)
  assert.equal(pathFromJackIndex(`${prefix}Movies/My%20Film/`), 'bot:Movies/My Film')
  assert.equal(pathFromJackIndex(`${prefix}file.mkv`, 'other'), 'other:file.mkv')
})

test('pathFromAlchemist keeps the Python slicing: first "/" after char 69 becomes the remote separator', () => {
  const prefix = 'https://alchemist.cyou/'.padEnd(69, 'x')
  assert.equal(pathFromAlchemist(`${prefix}remote/Some%2520Dir/a%E2%80%A2b.mkv`), 'remote:Some Dir/a-b.mkv')
})

test('toRclonePath passes raw rclone paths through', () => {
  assert.equal(toRclonePath('gd:folder/file', 'bot'), 'gd:folder/file')
})

test('rcloneBasename', () => {
  assert.equal(rcloneBasename('bot:Movies/My Film'), 'My Film')
  assert.equal(rcloneBasename('bot:Movies/My Film/'), 'My Film')
  assert.equal(rcloneBasename('bot:file.mkv'), 'file.mkv')
  assert.equal(rcloneBasename('bot:'), 'bot')
  assert.equal(rcloneBasename('C:\\Users\\me\\tree'), 'tree')
  assert.equal(rcloneBasename('/home/me/tree/'), 'tree')
})

test('nameFromUrl decodes the last path segment', () => {
  assert.equal(nameFromUrl('https://x.com/a/My%20File.zip?x=1'), 'My File.zip')
  assert.equal(nameFromUrl('https://x.com/'), null)
  assert.equal(nameFromUrl('not a url'), null)
})
