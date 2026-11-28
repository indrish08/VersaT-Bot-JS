// System stats from Node built-ins plus /proc on Linux. Deliberately avoids
// packages that shell out to PowerShell/WMI, which can hang on some Windows hosts.
// Values with no portable source are null (shown as "n/a").
import { readFile, statfs } from 'node:fs/promises'
import os from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'

/** /proc/meminfo -> { SwapTotal: bytes, ... } */
export function parseMeminfo(text) {
  const out = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^(\w+):\s+(\d+)\s*kB/)
    if (m) out[m[1]] = Number(m[2]) * 1024
  }
  return out
}

/** /proc/net/dev -> { rx, tx } summed over all interfaces except loopback */
export function parseNetDev(text) {
  let rx = 0
  let tx = 0
  for (const line of text.split('\n').slice(2)) {
    const [iface, data] = line.split(':')
    if (!data || iface.trim() === 'lo') continue
    const fields = data.trim().split(/\s+/).map(Number)
    rx += fields[0] || 0
    tx += fields[8] || 0
  }
  return { rx, tx }
}

/** /proc/cpuinfo -> number of physical cores (unique physical id + core id pairs) */
export function physicalCoresFromCpuinfo(text) {
  const cores = new Set()
  for (const block of text.split(/\n\s*\n/)) {
    const phys = block.match(/^physical id\s*:\s*(\d+)/m)?.[1]
    const core = block.match(/^core id\s*:\s*(\d+)/m)?.[1]
    if (phys !== undefined && core !== undefined) cores.add(`${phys}:${core}`)
  }
  return cores.size || null
}

const readProc = (p) => (process.platform === 'linux' ? readFile(p, 'utf8').catch(() => null) : Promise.resolve(null))

/** CPU usage over a short window from os.cpus() tick deltas (like psutil.cpu_percent(interval=0.5)). */
export async function cpuPercent(intervalMs = 500) {
  const snap = () =>
    os.cpus().reduce(
      (acc, c) => {
        const total = Object.values(c.times).reduce((a, b) => a + b, 0)
        return { idle: acc.idle + c.times.idle, total: acc.total + total }
      },
      { idle: 0, total: 0 },
    )
  const a = snap()
  await sleep(intervalMs)
  const b = snap()
  const total = b.total - a.total
  return total > 0 ? 100 * (1 - (b.idle - a.idle) / total) : 0
}

export async function systemStats(diskPath) {
  const [fs, cpuPct, meminfo, netdev, cpuinfo] = await Promise.all([
    statfs(diskPath),
    cpuPercent(),
    readProc('/proc/meminfo'),
    readProc('/proc/net/dev'),
    readProc('/proc/cpuinfo'),
  ])

  // same definitions as psutil.disk_usage
  const diskTotal = fs.blocks * fs.bsize
  const diskFree = fs.bavail * fs.bsize
  const diskUsed = diskTotal - fs.bfree * fs.bsize

  const memTotal = os.totalmem()
  const memFree = os.freemem() // MemAvailable on Linux
  const mem = meminfo ? parseMeminfo(meminfo) : null
  const net = netdev ? parseNetDev(netdev) : null

  return {
    disk: { total: diskTotal, used: diskUsed, free: diskFree, percent: diskUsed + diskFree > 0 ? (diskUsed / (diskUsed + diskFree)) * 100 : 0 },
    cpu: { percent: cpuPct, physical: cpuinfo ? physicalCoresFromCpuinfo(cpuinfo) : null, logical: os.availableParallelism() },
    mem: { total: memTotal, used: memTotal - memFree, free: memFree, percent: ((memTotal - memFree) / memTotal) * 100 },
    swap: mem?.SwapTotal !== undefined ? { total: mem.SwapTotal, used: mem.SwapTotal - (mem.SwapFree ?? 0) } : null,
    net,
    uptime: os.uptime(),
  }
}
