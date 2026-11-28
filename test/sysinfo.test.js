import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMeminfo, parseNetDev, physicalCoresFromCpuinfo, systemStats } from '../src/lib/sysinfo.js'

test('parseMeminfo converts kB to bytes', () => {
  const m = parseMeminfo('MemTotal:       16304280 kB\nSwapTotal:       2097148 kB\nSwapFree:        1048574 kB\nHugePages_Total:       0\n')
  assert.equal(m.MemTotal, 16304280 * 1024)
  assert.equal(m.SwapTotal, 2097148 * 1024)
  assert.equal(m.SwapFree, 1048574 * 1024)
  assert.equal(m.HugePages_Total, undefined)
})

test('parseNetDev sums all interfaces except loopback', () => {
  const text = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 5000      10    0    0    0     0          0         0     5000      10    0    0    0     0       0          0
  eth0: 1000      10    0    0    0     0          0         0      200       2    0    0    0     0       0          0
 wlan0:   24       1    0    0    0     0          0         0       30       1    0    0    0     0       0          0`
  assert.deepEqual(parseNetDev(text), { rx: 1024, tx: 230 })
})

test('physicalCoresFromCpuinfo counts unique physical/core pairs', () => {
  const block = (proc, phys, core) => `processor\t: ${proc}\nphysical id\t: ${phys}\ncore id\t\t: ${core}\n`
  // 2 physical cores with hyperthreading = 4 logical processors
  const text = [block(0, 0, 0), block(1, 0, 1), block(2, 0, 0), block(3, 0, 1)].join('\n')
  assert.equal(physicalCoresFromCpuinfo(text), 2)
  assert.equal(physicalCoresFromCpuinfo('processor : 0\n'), null)
})

test('systemStats returns sane values on this machine without hanging', async () => {
  const s = await systemStats(process.cwd())
  assert.ok(s.disk.total > 0 && s.disk.free >= 0)
  assert.ok(s.mem.total > 0 && s.mem.percent >= 0 && s.mem.percent <= 100)
  assert.ok(s.cpu.logical >= 1)
  assert.ok(s.cpu.percent >= 0 && s.cpu.percent <= 100)
  assert.ok(s.uptime > 0)
})
