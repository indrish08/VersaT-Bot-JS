import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { Dispatcher, filters } from '@mtcute/dispatcher'
import { TelegramClient } from '@mtcute/node'
import * as basic from './commands/basic.js'
import { ownerOnly } from './lib/auth.js'
import { getConfig } from './config.js'
import { copyCommand } from './transfer/rclone.js'
import { downloadMedia, tgLinkDownload, upload } from './transfer/telegram.js'

let config
try {
  config = getConfig()
} catch (e) {
  console.error(e.message)
  process.exit(1)
}

await mkdir(config.downloadDir, { recursive: true })
await mkdir(path.dirname(config.sessionPath), { recursive: true })

const tg = new TelegramClient({
  apiId: config.apiId,
  apiHash: config.apiHash,
  storage: config.sessionPath,
})
const dp = Dispatcher.for(tg)

const allowed = new Set(config.allowedIds)
if (allowed.size === 0) {
  console.warn('ALLOWED_IDS is empty: every command will be ignored. Add your user/chat IDs to .env.')
}
if (config.ownerIds.length === 0) {
  console.warn('OWNER_IDS is empty: /exec and /ls are disabled. Add your user ID to .env.')
}

/** Only listed users or chats may use the bot (it can run shell commands). */
const isAllowed = (msg) => {
  if (allowed.has(msg.sender?.id) || allowed.has(msg.chat.id)) return true
  console.warn(`ignored command from unauthorized sender ${msg.sender?.id} in chat ${msg.chat.id}: ${msg.text}`)
  return false
}

// [command names, handler(tg, msg)], same commands and aliases as the Python bot.
// /exec and /ls can read or change anything on the server, so they also need the
// sender's own user ID in OWNER_IDS: being in an allowed chat is not enough.
const commands = [
  [['start'], basic.start],
  [['help'], basic.help],
  [['ls'], ownerOnly(basic.listDirectory, config.ownerIds)],
  [['upload', 'up'], upload],
  [['download', 'dl'], downloadMedia],
  [['rclone', 'rc'], copyCommand],
  [['exec', 'e'], ownerOnly(basic.exec, config.ownerIds)],
  [['speedtest', 'st'], basic.speedtest],
  [['systeminfo', 'sys'], basic.systemInfo],
  [['forward', 'f'], basic.forward],
  [['ping', 'p'], basic.ping],
  [['tg'], tgLinkDownload],
]

for (const [names, handler] of commands) {
  dp.onNewMessage(filters.and(filters.command(names), isAllowed), async (msg) => {
    console.log(`[${msg.chat.id}] ${msg.text}`)
    try {
      await handler(tg, msg)
    } catch (e) {
      console.error(`/${names[0]} failed:`, e)
      await msg.replyText(`Error: ${e.message}`).catch(() => {})
    }
  })
}

let user
try {
  user = await tg.start({ botToken: config.botToken })
} catch (e) {
  const text = e?.text ?? ''
  if (/ACCESS_TOKEN_(EXPIRED|INVALID)|BOT_TOKEN_INVALID/.test(text)) {
    console.error(`Telegram rejected BOT_TOKEN (${text}). It was revoked or is wrong: get the current token from @BotFather and put it in .env.`)
  } else if (/API_ID_INVALID|API_ID_PUBLISHED_FLOOD/.test(text)) {
    console.error(`Telegram rejected API_ID/API_HASH (${text}). Check them at https://my.telegram.org.`)
  } else {
    console.error('Failed to start the bot:', e)
  }
  await tg.destroy().catch(() => {})
  process.exit(1)
}
console.log(`Starting Bot... (@${user.username})`)

for (const id of config.notifyIds) {
  await tg.sendText(id, 'Bot Started!').catch((e) => console.warn(`could not notify ${id}: ${e.message}`))
}

let stopping = false
async function shutdown(signal) {
  if (stopping) return
  stopping = true
  console.log(`${signal} received, stopping...`)
  await tg.destroy().catch(() => {})
  process.exit(0)
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
