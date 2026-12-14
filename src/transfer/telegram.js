import { createReadStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { FileLocation, InputMedia, html } from '@mtcute/node'
import { ROOT, getConfig } from '../config.js'
import { withFreePath } from '../lib/files.js'
import { argText, sanitizeFilename } from '../lib/format.js'
import { parseTmeLink } from '../lib/links.js'
import { createProgress } from '../lib/progress.js'
import { runOrThrow } from '../lib/run.js'
import { downloadDirect } from './direct.js'
import { downloadDrive } from './gdrive.js'
import { downloadRclone, isIndexUrl } from './rclone.js'

const EXT_BY_TYPE = { photo: '.jpg', voice: '.ogg', video: '.mp4', audio: '.mp3', sticker: '.webp' }

/** Paths typed by users are relative to the project root. */
export function resolveUserPath(p) {
  return path.resolve(ROOT, p)
}

/** Path shown back to the user: project-relative with forward slashes (what /up and /ls accept). */
export function displayPath(p) {
  const rel = path.relative(ROOT, p)
  return (rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : p).split(path.sep).join('/')
}

const del = (tg, m) => tg.deleteMessages([m]).catch(() => {})

/**
 * Save a Telegram media object into the download dir with a progress message,
 * under a free name ("video (1).mp4" if "video.mp4" exists). Writes to
 * `<dest>.part` and renames on success so a failed download never leaves a
 * truncated file under the final name.
 */
export async function downloadTelegramMedia(tg, media, status) {
  const { downloadDir } = getConfig()
  const fileName = sanitizeFilename(
    media.fileName || `${media.type ?? 'file'}_${Date.now()}${EXT_BY_TYPE[media.type] ?? ''}`,
  )
  return withFreePath(downloadDir, fileName, async (dest) => {
    const tmp = `${dest}.part`
    try {
      await tg.downloadToFile(tmp, media, {
        fileSize: media.fileSize,
        progressCallback: createProgress(tg, status, { type: 'Down', fileName }),
      })
      await rename(tmp, dest)
    } catch (err) {
      await rm(tmp, { force: true })
      throw err
    }
    return dest
  })
}

/** Route a URL to the right downloader. */
async function downloadUrl(tg, url, status) {
  const { downloadDir } = getConfig()
  const onProgress = createProgress(tg, status, { type: 'Down', fileName: url })
  if (isIndexUrl(url)) return downloadRclone(url, downloadDir)
  if (url.startsWith('https://drive.google.com/')) return downloadDrive(url, downloadDir, onProgress)
  if (/^https?:\/\//i.test(url)) return downloadDirect(url, downloadDir, onProgress)
  throw new Error('Unsupported link. Send an http(s) URL, a Google Drive link, or reply to a media message.')
}

/** /download, /dl. Returns the local path, or null if nothing was downloaded. */
export async function downloadMedia(tg, msg) {
  const arg = msg.command[1]
  const status = await msg.replyText('Downloading...')
  let filePath = null
  let error = null
  try {
    if (!arg) {
      const replied = await msg.getReplyTo()
      if (!(replied?.media instanceof FileLocation)) {
        await del(tg, status)
        await msg.replyText('Please tag a media message with the /download command.')
        return null
      }
      filePath = await downloadTelegramMedia(tg, replied.media, status)
    } else {
      filePath = await downloadUrl(tg, arg, status)
    }
  } catch (e) {
    error = e
    console.error('download failed:', e)
  } finally {
    await del(tg, status)
  }

  if (!filePath) {
    await msg.replyText(`Download Failed!${error ? `\n${error.message}` : ''}`)
    return null
  }
  await msg.replyText(html`Downloaded successfully to:
<code>${displayPath(filePath)}</code>`)
  return filePath
}

/** RAR volumes must go up in numeric order: "part2" before "part10". */
export function sortPartNames(names) {
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

async function sendDocument(tg, msg, filePath, replyTo, fileName = path.basename(filePath)) {
  const status = await msg.replyText('Uploading...')
  try {
    return await tg.sendMedia(
      msg.chat.id,
      InputMedia.document(createReadStream(filePath), {
        fileName,
        caption: html`<code>${fileName}</code>`,
      }),
      {
        replyTo,
        progressCallback: createProgress(tg, status, { type: 'Up', fileName }),
      },
    )
  } finally {
    await del(tg, status)
  }
}

/**
 * Upload one file. Files over SPLIT_SIZE are split into RAR volumes which are
 * uploaded in order, each replying to the previous part. Returns the last sent message.
 */
export async function uploadMedia(tg, msg, filePath, replyTo = msg.id) {
  const { splitSize, bins } = getConfig()
  const { size } = await stat(filePath)
  const fileName = path.basename(filePath)

  if (size <= splitSize) return sendDocument(tg, msg, filePath, replyTo, fileName)

  const status = await msg.replyText(html`Splitting...
${fileName}`)
  const partsDir = `${filePath}_rar`
  await mkdir(partsDir, { recursive: true })
  try {
    // -m0 store only, -v<n>b volumes of n bytes, -ep1 don't store the source folder path
    await runOrThrow(bins.rar, ['a', '-m0', `-v${splitSize}b`, '-ep1', '-y', '--', path.join(partsDir, fileName), filePath])
    await del(tg, status)

    let reply = null
    for (const part of sortPartNames(await readdir(partsDir))) {
      reply = await sendDocument(tg, msg, path.join(partsDir, part), replyTo)
      replyTo = reply.id
    }
    return reply
  } finally {
    await del(tg, status)
    await rm(partsDir, { recursive: true, force: true })
  }
}

/** Upload a folder: a bold header message, then subfolders (recursively), then files, all threaded as replies. */
export async function uploadFolder(tg, msg, dirPath, replyTo = msg.id) {
  let reply = await tg.sendText(msg.chat.id, html`<b>${path.basename(dirPath)}</b>`, { replyTo })
  const header = reply
  const entries = (await readdir(dirPath, { withFileTypes: true })).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )

  for (const entry of entries) {
    if (entry.isDirectory()) await uploadFolder(tg, msg, path.join(dirPath, entry.name), header.id)
  }
  for (const entry of entries) {
    if (entry.isFile()) {
      // uploadMedia returns null when nothing was sent; keep threading from the last real message
      reply = (await uploadMedia(tg, msg, path.join(dirPath, entry.name), reply.id)) ?? reply
      await sleep(1000)
    }
  }
}

/** /upload, /up: upload a local path, or download a link first and upload the result. */
export async function upload(tg, msg) {
  if (msg.command.length === 1) {
    await msg.replyText('Give link or file path to Upload.')
    return
  }

  let target
  if (msg.command[1].startsWith('http')) {
    target = await downloadMedia(tg, msg)
    if (!target) return
  } else {
    target = resolveUserPath(argText(msg.text))
  }

  let info
  try {
    info = await stat(target)
  } catch {
    await msg.replyText(html`Path not found: <code>${displayPath(target)}</code>`)
    return
  }

  if (info.isDirectory()) await uploadFolder(tg, msg, target)
  else await uploadMedia(tg, msg, target)
  await msg.answerText(html`<b>Upload Completed : ${path.basename(target)}</b>`)
}

/** /tg: download the media of a t.me message link (from the argument or the replied message). */
export async function tgLinkDownload(tg, msg) {
  const replied = await msg.getReplyTo()
  const text = replied?.text || argText(msg.text)
  const link = parseTmeLink(text)
  if (!link) {
    await msg.replyText('Send a Telegram message link, e.g. /tg https://t.me/channel/123')
    return
  }

  const [target] = await tg.getMessages(link.chatId, link.messageId)
  if (!(target?.media instanceof FileLocation)) {
    await msg.replyText('That message has no downloadable media.')
    return
  }

  const status = await msg.replyText('Downloading...')
  let filePath = null
  try {
    filePath = await downloadTelegramMedia(tg, target.media, status)
  } finally {
    await del(tg, status)
  }
  await msg.replyText(html`Downloaded successfully to:
<code>${displayPath(filePath)}</code>`)
}
