#!/usr/bin/env node
// Cross-platform replacement for the old start.sh:
//   - downloads rclone and Ookla's speedtest CLI into ./bin when they aren't installed
//   - fetches rclone.conf from RCLONE_CONFIG_URL (if set) into rclone's default config path
//   - warns about missing rar (needed only to split files over SPLIT_SIZE)
// Usage: npm run setup [-- --force]
import { existsSync } from 'node:fs'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { unzipSync } from 'fflate'
import { BIN_DIR, ROOT, resolveBin } from '../src/config.js'
import { run } from '../src/lib/run.js'

const force = process.argv.includes('--force')
const EXE = process.platform === 'win32' ? '.exe' : ''

const envFile = path.join(ROOT, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

async function works(bin, args) {
  try {
    return (await run(bin, args, { timeout: 30_000 })).code === 0
  } catch {
    return false
  }
}

async function download(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

/** Minimal ustar reader: returns { name: Uint8Array } for regular files. */
function untar(buf) {
  const files = {}
  for (let off = 0; off + 512 <= buf.length; ) {
    const header = buf.subarray(off, off + 512)
    if (header.every((b) => b === 0)) break
    const str = (a, b) => new TextDecoder().decode(header.subarray(a, b)).replace(/\0.*$/s, '')
    const name = (str(345, 500) ? `${str(345, 500)}/` : '') + str(0, 100)
    const size = parseInt(str(124, 136).trim() || '0', 8)
    const type = str(156, 157)
    if (type === '0' || type === '') files[name] = buf.subarray(off + 512, off + 512 + size)
    off += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

/** Pull `exeName` (matched by basename) out of a .zip or .tgz archive into ./bin. */
async function installFrom(url, exeName) {
  console.log(`  downloading ${url}`)
  const data = await download(url)
  const files = url.endsWith('.zip') ? unzipSync(data) : untar(gunzipSync(data))
  const entry = Object.entries(files).find(([name]) => path.posix.basename(name) === exeName)
  if (!entry) throw new Error(`${exeName} not found inside ${url}`)
  await mkdir(BIN_DIR, { recursive: true })
  const dest = path.join(BIN_DIR, exeName)
  await writeFile(dest, entry[1])
  await chmod(dest, 0o755)
  console.log(`  installed ${path.relative(ROOT, dest)}`)
  return dest
}

function rcloneUrl() {
  const osName = { win32: 'windows', darwin: 'osx', linux: 'linux', freebsd: 'freebsd' }[process.platform]
  const arch = { x64: 'amd64', arm64: 'arm64', ia32: '386', arm: 'arm-v7' }[process.arch]
  if (!osName || !arch) throw new Error(`no rclone build known for ${process.platform}/${process.arch}`)
  return `https://downloads.rclone.org/rclone-current-${osName}-${arch}.zip`
}

function speedtestUrl() {
  const base = 'https://install.speedtest.net/app/cli/ookla-speedtest-1.2.0'
  if (process.platform === 'win32') return `${base}-win64.zip`
  if (process.platform === 'darwin') return `${base}-macosx-universal.tgz`
  if (process.platform === 'linux') {
    const arch = { x64: 'x86_64', arm64: 'aarch64', ia32: 'i386', arm: 'armhf' }[process.arch]
    if (arch) return `${base}-linux-${arch}.tgz`
  }
  throw new Error(`no speedtest build known for ${process.platform}/${process.arch}`)
}

async function ensure(name, envKey, versionArgs, urlFn) {
  const current = resolveBin(process.env[envKey], name)
  if (!force && (await works(current, versionArgs))) {
    console.log(`✓ ${name}: ${current}`)
    return current
  }
  console.log(`• ${name}: not found, installing into ./bin`)
  try {
    return await installFrom(urlFn(), name + EXE)
  } catch (e) {
    console.warn(`✗ ${name}: ${e.message}. Install it manually or set ${envKey} in .env.`)
    return null
  }
}

const rclone = await ensure('rclone', 'RCLONE_PATH', ['version'], rcloneUrl)
await ensure('speedtest', 'SPEEDTEST_PATH', ['--version'], speedtestUrl)

const configUrl = process.env.RCLONE_CONFIG_URL?.trim()
if (configUrl && rclone) {
  // ask rclone where it looks for its config so the file lands in the right place on any OS
  const res = await run(rclone, ['config', 'file']).catch(() => null)
  const reported = res?.stdout.trim().split('\n').pop()?.trim()
  const confPath = reported && path.isAbsolute(reported) ? reported : path.join(os.homedir(), '.config', 'rclone', 'rclone.conf')
  try {
    const conf = await download(configUrl)
    const existing = existsSync(confPath) ? await readFile(confPath) : null
    if (existing && Buffer.compare(existing, Buffer.from(conf)) === 0) {
      console.log(`✓ rclone.conf up to date: ${confPath}`)
    } else if (existing && !force) {
      // never clobber a config someone may have edited by hand (fresh hosts like Heroku have none)
      console.warn(`! rclone.conf exists and differs from RCLONE_CONFIG_URL; kept it. Run with --force to replace: ${confPath}`)
    } else {
      await mkdir(path.dirname(confPath), { recursive: true })
      await writeFile(confPath, conf)
      console.log(`✓ rclone.conf written to ${confPath}`)
    }
  } catch (e) {
    console.warn(`✗ rclone.conf: ${e.message}`)
  }
}

const rar = resolveBin(process.env.RAR_PATH, 'rar')
if (await works(rar, ['-iver'])) console.log(`✓ rar: ${rar}`)
else console.warn('! rar not found: files larger than SPLIT_SIZE cannot be split. Install RAR (rarlab.com) or set RAR_PATH.')
