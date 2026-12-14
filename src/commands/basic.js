import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { InputMedia } from '@mtcute/node'
import { ROOT, getConfig } from '../config.js'
import { argText, sizeH, timeH } from '../lib/format.js'
import { extractTmeLinks } from '../lib/links.js'
import { run } from '../lib/run.js'
import { systemStats } from '../lib/sysinfo.js'
import { displayPath, resolveUserPath } from '../transfer/telegram.js'

const TG_TEXT_LIMIT = 4096

/** Long text goes out as a .txt document instead of failing on Telegram's message limit. */
async function replyLong(msg, text, fileName = 'output.txt') {
  if (text.length < TG_TEXT_LIMIT) return msg.replyText(text)
  return msg.replyMedia(InputMedia.document(Buffer.from(text), { fileName }))
}

export async function ping(tg, msg) {
  const start = performance.now()
  const reply = await msg.replyText('Pinging...')
  const ms = performance.now() - start
  await tg.editMessage({ message: reply, text: `Pong! \n${ms.toFixed(2)} ms` })
}

export async function start(_tg, msg) {
  await msg.replyText('Welcome to VersaT bot! You can use /help to see available commands.')
}

export async function help(_tg, msg) {
  await msg.replyText(
    [
      'Here are the available commands:',
      '- /start - Check bot alive status.',
      '- /help - Get available commands.',
      '- /ls - List directory.',
      '- /download - or /dl to download files.',
      '- /upload - or /up to upload files.',
      '- /rclone - or /rc to copy a path to the rclone remote.',
      '- /tg - Download media from a Telegram message link.',
      '- /forward - or /f to forward linked messages.',
      '- /exec - or /e to execute shell commands.',
      '- /speedtest - or /st to check internet speed.',
      '- /systeminfo - or /sys to check system information.',
      '- /ping - Check ping.',
    ].join('\n'),
  )
}

/** /ls [path]: folders first, then files with sizes. */
export async function listDirectory(_tg, msg) {
  const arg = argText(msg.text)
  const dir = arg ? resolveUserPath(arg) : ROOT

  let entries
  try {
    entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  } catch (e) {
    await msg.replyText(`Cannot list ${displayPath(dir)}: ${e.code ?? e.message}`)
    return
  }

  const lines = [`Current Folder : ${path.basename(dir)}`, '']
  for (const e of entries) if (e.isDirectory()) lines.push(`📁 ${e.name}`)
  for (const e of entries) {
    if (e.isDirectory()) continue
    const size = await stat(path.join(dir, e.name)).then((s) => sizeH(s.size), () => '?')
    lines.push(`${e.name} [${size}]`)
  }
  await replyLong(msg, lines.join('\n'), 'listing.txt')
}

/** /exec, /e: run a program directly (no shell), reply with its output. */
export async function exec(_tg, msg) {
  const argv = msg.command.slice(1)
  if (argv.length === 0) {
    await msg.replyText('No commands to execute.')
    return
  }
  let res
  try {
    res = await run(argv[0], argv.slice(1), { cwd: ROOT, timeout: 10 * 60 * 1000 })
  } catch (e) {
    await msg.replyText(e.message)
    return
  }
  await replyLong(msg, formatExecOutput(res))
}

/** /exec reply text: stdout, then labelled stderr, then the exit code when it is non-zero. */
export function formatExecOutput({ code, signal, stdout, stderr }) {
  const status = code === 0 ? '' : `exit code ${code}${signal ? ` (${signal})` : ''}`
  if (!stdout.trim() && !stderr.trim()) return status ? `No Output (${status})` : 'No Output'
  const parts = []
  if (stdout.trim()) parts.push(stdout.trimEnd())
  if (stderr.trim()) parts.push(`stderr:\n${stderr.trimEnd()}`)
  if (status) parts.push(`[${status}]`)
  return parts.join('\n\n')
}

/**
 * Ookla CLI `--format=json` output -> { text, imageUrl }. Output can contain log
 * lines, so the first JSON object with type "result" is used. Bandwidth is in bytes/s.
 */
export function parseSpeedtest(stdout) {
  const result = stdout
    .split('\n')
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .find((obj) => obj?.type === 'result')
  if (!result) return null

  const lines = [
    'Internet Speed...',
    `Download : ${sizeH(result.download?.bandwidth ?? 0)} / s`,
    `Upload : ${sizeH(result.upload?.bandwidth ?? 0)} / s`,
  ]
  if (result.ping?.latency !== undefined) lines.push(`Ping : ${Number(result.ping.latency).toFixed(2)} ms`)
  if (result.server?.name) lines.push(`Server : ${result.server.name} (${result.server.location ?? '?'})`)
  // appending .png to the result URL gives the shareable result image
  return { text: lines.join('\n'), imageUrl: result.result?.url ? `${result.result.url}.png` : null }
}

/** /speedtest, /st: runs Ookla's official speedtest CLI. */
export async function speedtest(tg, msg) {
  const status = await msg.replyText('Speed Test Started...')
  try {
    const res = await run(getConfig().bins.speedtest, ['--format=json', '--accept-license', '--accept-gdpr'], {
      timeout: 3 * 60 * 1000,
    })
    const parsed = parseSpeedtest(res.stdout)
    if (!parsed) throw new Error((res.stderr || res.stdout).trim() || `speedtest exited with code ${res.code}`)

    try {
      if (!parsed.imageUrl) throw new Error('no share url')
      await msg.replyMedia(InputMedia.photo(parsed.imageUrl, { caption: parsed.text }))
    } catch {
      await msg.replyText(parsed.text)
    }
  } catch (e) {
    await msg.replyText(`Speed test failed: ${e.message}`)
  } finally {
    await tg.deleteMessages([status]).catch(() => {})
  }
}

/** /systeminfo, /sys */
export async function systemInfo(_tg, msg) {
  const s = await systemStats(ROOT)
  const pct = (n) => `${n.toFixed(1)}%`
  const swap = s.swap
    ? `${sizeH(s.swap.total)} | Used : ${pct(s.swap.total > 0 ? (s.swap.used / s.swap.total) * 100 : 0)}`
    : 'n/a'
  const net = s.net ? `Upload : ${sizeH(s.net.tx)} | Download : ${sizeH(s.net.rx)}` : 'n/a'

  await msg.replyText(
    [
      `Total Disk Space: ${sizeH(s.disk.total)}`,
      `Used : ${sizeH(s.disk.used)} | Free : ${sizeH(s.disk.free)}`,
      '',
      'Resource Usage :',
      `CPU : ${pct(s.cpu.percent)} | RAM : ${pct(s.mem.percent)} | Disk : ${pct(s.disk.percent)}`,
      '',
      'CPU Cores Count: ',
      `Physical : ${s.cpu.physical ?? 'n/a'} | Total : ${s.cpu.logical}`,
      '',
      `Total RAM : ${sizeH(s.mem.total)}`,
      `Used : ${sizeH(s.mem.used)} | Free : ${sizeH(s.mem.free)}`,
      `Swap Memory : ${swap}`,
      '',
      'Network :',
      net,
      '',
      `OS Uptime : ${timeH(s.uptime)}`,
    ].join('\n'),
  )
}

/** /forward, /f: forward every t.me message link (one per line, the argument else the replied message) to FORWARD_TARGET. */
export async function forward(tg, msg) {
  const links = extractTmeLinks(argText(msg.text) || (await msg.getReplyTo())?.text)
  if (links.length === 0) {
    await msg.replyText('Send or reply to t.me message links, one per line.')
    return
  }
  const target = getConfig().forwardTarget
  let ok = 0
  const failed = []
  for (const { chatId, messageId } of links) {
    try {
      await tg.forwardMessagesById({ fromChatId: chatId, messages: [messageId], toChatId: target, silent: true })
      ok++
    } catch (e) {
      failed.push(`${chatId}/${messageId}: ${e.message}`)
    }
  }
  await msg.replyText(
    `Forwarded ${ok} of ${links.length} message(s) to ${target}.` +
      (failed.length ? `\nFailed:\n${failed.join('\n')}` : ''),
  )
}
