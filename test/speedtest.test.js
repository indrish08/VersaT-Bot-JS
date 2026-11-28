import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSpeedtest } from '../src/commands/basic.js'

// Shape of Ookla speedtest CLI 1.2 `--format=json` output (values made up)
const result = {
  type: 'result',
  timestamp: '2026-11-27T10:00:00Z',
  ping: { jitter: 0.5, latency: 12.345, low: 11, high: 14 },
  download: { bandwidth: 12_500_000, bytes: 150_000_000, elapsed: 12000 },
  upload: { bandwidth: 2_621_440, bytes: 30_000_000, elapsed: 11000 },
  isp: 'Example ISP',
  server: { id: 1, host: 'speed.example.net', port: 8080, name: 'Example', location: 'Chennai', country: 'India' },
  result: { id: 'abc-123', url: 'https://www.speedtest.net/result/c/abc-123', persisted: true },
}

test('parseSpeedtest reads the result line, skipping log lines', () => {
  const stdout = `{"type":"log","message":"Server selection"}\nnot json at all\n${JSON.stringify(result)}\n`
  const parsed = parseSpeedtest(stdout)
  assert.equal(parsed.imageUrl, 'https://www.speedtest.net/result/c/abc-123.png')
  assert.equal(
    parsed.text,
    [
      'Internet Speed...',
      'Download : 11.92MiB / s',
      'Upload : 2.50MiB / s',
      'Ping : 12.35 ms',
      'Server : Example (Chennai)',
    ].join('\n'),
  )
})

test('parseSpeedtest without a share url or server info still produces text', () => {
  const minimal = { type: 'result', download: { bandwidth: 1024 }, upload: { bandwidth: 512 } }
  const parsed = parseSpeedtest(JSON.stringify(minimal))
  assert.equal(parsed.imageUrl, null)
  assert.equal(parsed.text, 'Internet Speed...\nDownload : 1.00KiB / s\nUpload : 512.00B / s')
})

test('parseSpeedtest returns null when there is no result', () => {
  assert.equal(parseSpeedtest('{"type":"log"}\nerror: license not accepted'), null)
  assert.equal(parseSpeedtest(''), null)
})
