import assert from 'node:assert/strict'
import { test } from 'node:test'
import { argText, filenameFromDisposition, sanitizeFilename, sizeH, timeH } from '../src/lib/format.js'

// Expected values were produced by running the original Python size_h / time_h.
test('sizeH matches the Python size_h', () => {
  const cases = [
    [0, '0.00B'],
    [1, '1.00B'],
    [1023, '1023.00B'],
    [1024, '1.00KiB'],
    [1536, '1.50KiB'],
    [1048576, '1.00MiB'],
    [123456789, '117.74MiB'],
    [5 * 1024 ** 3, '5.00GiB'],
    [2097152000, '1.95GiB'],
    [3 * 1024 ** 5, '3.00TiB'],
  ]
  for (const [input, expected] of cases) assert.equal(sizeH(input), expected, `sizeH(${input})`)
})

test('timeH matches the Python time_h below one day', () => {
  const cases = [
    [0, '00s'],
    [5, '05s'],
    [59, '59s'],
    [60, '01m 00s'],
    [61, '01m 01s'],
    [3599, '59m 59s'],
    [3600, '1h 00m 00s'],
    [3725, '1h 02m 05s'],
    [86399, '23h 59m 59s'],
    [12.7, '12s'],
  ]
  for (const [input, expected] of cases) assert.equal(timeH(input), expected, `timeH(${input})`)
})

test('timeH keeps days instead of wrapping at 24h', () => {
  assert.equal(timeH(86400), '1d 00h 00m 00s')
  assert.equal(timeH(2 * 86400 + 3725), '2d 01h 02m 05s')
  assert.equal(timeH(Infinity), '00s')
  assert.equal(timeH(-5), '00s')
})

test('argText returns everything after the first space', () => {
  assert.equal(argText('/up downloads/my file.mkv'), 'downloads/my file.mkv')
  assert.equal(argText('/up'), '')
  assert.equal(argText('/ls  folder '), 'folder')
})

test('filenameFromDisposition handles plain, quoted and RFC 5987 forms', () => {
  assert.equal(filenameFromDisposition('attachment; filename="a b.zip"'), 'a b.zip')
  assert.equal(filenameFromDisposition('attachment; filename=plain.txt'), 'plain.txt')
  assert.equal(filenameFromDisposition("attachment; filename*=UTF-8''%E2%9C%93%20ok.pdf"), '✓ ok.pdf')
  assert.equal(filenameFromDisposition('inline'), null)
  assert.equal(filenameFromDisposition(null), null)
})

test('sanitizeFilename blocks path traversal and invalid characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), '.._.._etc_passwd')
  assert.equal(sanitizeFilename('a:b*c?.txt'), 'a_b_c_.txt')
  assert.equal(sanitizeFilename('..'), '_')
  assert.equal(sanitizeFilename(''), 'download')
})
