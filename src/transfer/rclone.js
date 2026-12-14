import { getConfig } from '../config.js'
import { withFreePath } from '../lib/files.js'
import { sanitizeFilename } from '../lib/format.js'
import { runOrThrow } from '../lib/run.js'

export const INDEX_HOSTS = ['alchemist.cyou', 'jackdrive038.workers.dev']

/** Lenient percent-decoding like Python's urllib.parse.unquote (malformed escapes are left as-is). */
export function unquote(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s.replace(/(%[0-9a-f]{2})+/gi, (seq) => {
      try {
        return decodeURIComponent(seq)
      } catch {
        return seq
      }
    })
  }
}

/**
 * alchemist.cyou index URL -> rclone path. Ported as-is from the Python bot:
 * drops the first 69 characters (the index prefix), turns the first "/" into
 * the remote separator, and double-decodes.
 */
export function pathFromAlchemist(url) {
  const p = url.slice(69).replace('/', ':')
  return unquote(unquote(p).replaceAll('•', '-'))
}

/** True when the URL's host is an index host (or a subdomain of one). Substring matches are not enough. */
export function isIndexUrl(url) {
  let host
  try {
    host = new URL(url).hostname
  } catch {
    return false
  }
  return INDEX_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
}

/** jackdrive038.workers.dev index URL -> "<remote>:<path>" (drops the 43-character prefix). */
export function pathFromJackIndex(url, remote = 'bot') {
  const p = url.endsWith('/') ? url.slice(43, -1) : url.slice(43)
  return `${remote}:${unquote(p)}`
}

/** Index URL or raw rclone path -> rclone path. */
export function toRclonePath(input, remote) {
  if (input.includes('alchemist.cyou')) return pathFromAlchemist(input)
  if (input.includes('jackdrive038.workers.dev')) return pathFromJackIndex(input, remote)
  return input
}

/**
 * Last path component of an rclone path: "remote:dir/file.mkv" -> "file.mkv",
 * "remote:" -> "remote", and local paths with either separator ("C:\dl\x" -> "x").
 */
export function rcloneBasename(p) {
  const parts = p.split(/[/\\:]+/).filter(Boolean)
  return sanitizeFilename(parts.pop() ?? p)
}

/** Download an index URL / rclone path into destDir via `rclone copy`. Returns the local path. */
export async function downloadRclone(input, destDir) {
  const { rcloneRemote, bins } = getConfig()
  const src = toRclonePath(input, rcloneRemote)
  return withFreePath(destDir, rcloneBasename(src), async (dest) => {
    await runOrThrow(bins.rclone, ['copy', '--', src, dest])
    return dest
  })
}

/** /rclone, /rc: copy an rclone path (or alchemist URL) to the bot remote. */
export async function copyCommand(tg, msg) {
  const arg = msg.command[1]
  if (!arg) {
    await msg.replyText('Give an rclone path or index link to copy.')
    return
  }
  const { rcloneRemote, bins } = getConfig()
  const src = arg.startsWith('https://alchemist.cyou/') ? pathFromAlchemist(arg) : arg
  const status = await msg.replyText('Transfer Started...')
  try {
    await runOrThrow(bins.rclone, ['copy', '--', src, `${rcloneRemote}:${rcloneBasename(src)}`])
  } finally {
    await tg.deleteMessages([status]).catch(() => {})
  }
  await msg.replyText('Transfer Completed...')
}
