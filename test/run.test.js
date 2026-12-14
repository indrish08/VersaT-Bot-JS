import assert from 'node:assert/strict'
import { test } from 'node:test'
import { run, runOrThrow } from '../src/lib/run.js'

const node = process.execPath

test('arguments are passed literally, never through a shell', async () => {
  const evil = 'a;echo pwned && whoami | $(id) `id`'
  const res = await run(node, ['-e', 'process.stdout.write(process.argv[1])', evil])
  assert.equal(res.code, 0)
  assert.equal(res.stdout, evil)
})

test('captures stdout, stderr and exit code', async () => {
  const res = await run(node, ['-e', 'console.log("out"); console.error("err"); process.exit(3)'])
  assert.equal(res.code, 3)
  assert.equal(res.stdout.trim(), 'out')
  assert.equal(res.stderr.trim(), 'err')
})

test('missing program rejects with a helpful message', async () => {
  await assert.rejects(run('definitely-not-a-real-binary-xyz', []), /was not found/)
})

test('a failed spawn leaves nothing keeping the process alive', async () => {
  // Regression: spawn's own `timeout` timer leaked when the program failed to start,
  // keeping the event loop alive for the whole timeout. Run the scenario in a fresh
  // process and require it to exit on its own long before the 60s timer would fire.
  const runUrl = new URL('../src/lib/run.js', import.meta.url).href
  const script = `
    const { run } = await import(${JSON.stringify(runUrl)})
    await run('definitely-not-a-real-binary-xyz', [], { timeout: 60000 }).catch(() => {})
  `
  const start = Date.now()
  const res = await run(node, ['--input-type=module', '-e', script], { timeout: 20_000 })
  assert.equal(res.code, 0, res.stderr)
  assert.ok(Date.now() - start < 15_000, 'process stayed alive after a failed spawn')
})

test('timeout kills a long-running process', async () => {
  const start = Date.now()
  const res = await run(node, ['-e', 'setTimeout(() => {}, 30000)'], { timeout: 300 })
  assert.ok(Date.now() - start < 10_000)
  assert.notEqual(res.code, 0)
})

test('runOrThrow includes stderr on failure', async () => {
  await assert.rejects(runOrThrow(node, ['-e', 'console.error("boom"); process.exit(2)']), /code 2:\nboom/)
})

test('timeout escalates to SIGKILL when the process ignores SIGTERM', { timeout: 15_000 }, async () => {
  const ignoreTerm = 'process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000)'
  const start = Date.now()
  const res = await run(node, ['-e', ignoreTerm], { timeout: 1000, killGrace: 300 })
  assert.ok(Date.now() - start < 10_000)
  assert.equal(res.stdout.trim(), 'ready', 'child had installed its SIGTERM handler before the timeout')
  if (process.platform !== 'win32') assert.equal(res.signal, 'SIGKILL')
  assert.notEqual(res.code, 0)
})

test('timers are cleared once the process exits, so nothing keeps the caller alive', async () => {
  // Run in a fresh process: if run() left its 60s timeout or the 5s SIGKILL
  // follow-up armed, that process could not exit on its own in time.
  const runUrl = new URL('../src/lib/run.js', import.meta.url).href
  const script = `
    const { run } = await import(${JSON.stringify(runUrl)})
    const node = process.execPath
    await run(node, ['-e', ''], { timeout: 60000 })                          // exits normally
    await run(node, ['-e', 'setTimeout(() => {}, 30000)'], { timeout: 200 }) // honours SIGTERM
  `
  const start = Date.now()
  const res = await run(node, ['--input-type=module', '-e', script], { timeout: 20_000 })
  assert.equal(res.code, 0, res.stderr)
  assert.ok(Date.now() - start < 4_000, 'a run() timer kept the process alive')
})
