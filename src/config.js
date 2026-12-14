import { existsSync } from 'node:fs'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '..')
export const BIN_DIR = path.join(ROOT, 'bin')

const EXE = process.platform === 'win32' ? '.exe' : ''
const DEFAULT_SPLIT_SIZE = 2097152000 // just under Telegram's 2000 MiB per-file limit

/** Parse "123, -1001956807784" into [123, -1001956807784]. */
export function parseIdList(value, name = 'id list') {
  if (!value || !value.trim()) return []
  return value
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((part) => {
      if (!/^-?\d+$/.test(part)) throw new Error(`${name}: "${part}" is not a numeric Telegram ID`)
      return Number(part)
    })
}

/** An explicit path from env wins, then a copy fetched into ./bin by `npm run setup`, then PATH. */
export function resolveBin(envValue, name) {
  if (envValue && envValue.trim()) return envValue.trim()
  const local = path.join(BIN_DIR, name + EXE)
  return existsSync(local) ? local : name
}

/** Build and validate the config from an env object. Throws one error listing every problem. */
export function loadConfig(env = process.env) {
  const problems = []
  const required = (key) => {
    const v = env[key]?.trim()
    if (!v) problems.push(`${key} is required`)
    return v ?? ''
  }

  const apiIdRaw = required('API_ID')
  const apiHash = required('API_HASH')
  const botToken = required('BOT_TOKEN')

  const apiId = Number(apiIdRaw)
  if (apiIdRaw && !Number.isInteger(apiId)) problems.push('API_ID must be an integer')

  let allowedIds = []
  let ownerIds = []
  let notifyIds = []
  try {
    allowedIds = parseIdList(env.ALLOWED_IDS, 'ALLOWED_IDS')
  } catch (e) {
    problems.push(e.message)
  }
  try {
    ownerIds = parseIdList(env.OWNER_IDS, 'OWNER_IDS')
    for (const id of ownerIds) {
      if (id <= 0) problems.push(`OWNER_IDS: "${id}" is a chat ID; owners must be user IDs`)
    }
  } catch (e) {
    problems.push(e.message)
  }
  try {
    notifyIds = parseIdList(env.NOTIFY_IDS, 'NOTIFY_IDS')
  } catch (e) {
    problems.push(e.message)
  }

  const splitSize = env.SPLIT_SIZE?.trim() ? Number(env.SPLIT_SIZE) : DEFAULT_SPLIT_SIZE
  if (!Number.isInteger(splitSize) || splitSize <= 0) problems.push('SPLIT_SIZE must be a positive integer (bytes)')

  if (problems.length) {
    throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}\nCopy .env.example to .env and fill it in.`)
  }

  return Object.freeze({
    apiId,
    apiHash,
    botToken,
    allowedIds,
    ownerIds,
    notifyIds,
    splitSize,
    downloadDir: path.resolve(ROOT, env.DOWNLOAD_DIR?.trim() || 'downloads'),
    sessionPath: path.resolve(ROOT, env.SESSION_PATH?.trim() || 'data/versat-bot.session'),
    rcloneRemote: env.RCLONE_REMOTE?.trim() || 'bot',
    gdriveRemote: env.GDRIVE_REMOTE?.trim() || '',
    forwardTarget: env.FORWARD_TARGET?.trim() || 'tg_premium_today',
    bins: Object.freeze({
      rclone: resolveBin(env.RCLONE_PATH, 'rclone'),
      rar: resolveBin(env.RAR_PATH, 'rar'),
      speedtest: resolveBin(env.SPEEDTEST_PATH, 'speedtest'),
    }),
  })
}

let cached
/** Load .env from the project root (if present) once, then return the validated config. */
export function getConfig() {
  if (!cached) {
    const envFile = path.join(ROOT, '.env')
    if (existsSync(envFile)) process.loadEnvFile(envFile)
    cached = loadConfig(process.env)
  }
  return cached
}
