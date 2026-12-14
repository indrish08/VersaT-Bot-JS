import { getConfig } from '../config.js'
import { withFreePath } from '../lib/files.js'
import { filenameFromDisposition, sanitizeFilename } from '../lib/format.js'
import { responseToFile } from '../lib/http.js'
import { runOrThrow } from '../lib/run.js'

const ID_RE = /^[\w-]{10,}$/
const REFUSED_MESSAGE = 'Google Drive refused the download (file is private, or its download quota is exceeded).'

/** Pull the file/folder ID out of the usual Google Drive link shapes. */
export function extractDriveId(url) {
  const m =
    url.match(/\/(?:file\/d|folders|drive\/folders)\/([\w-]+)/) ?? url.match(/[?&]id=([\w-]+)/)
  return m && ID_RE.test(m[1]) ? m[1] : null
}

export function isDriveFolder(url) {
  return /\/folders\//.test(url) || /[?&]folder/.test(url)
}

/** Download a public Drive link (file or folder) into destDir. Replaces gdown. */
export async function downloadDrive(url, destDir, onProgress) {
  const id = extractDriveId(url)
  if (!id) throw new Error('Could not find a Google Drive file or folder ID in that link.')
  return isDriveFolder(url) ? downloadFolder(id, destDir) : downloadFile(id, destDir, onProgress)
}

async function downloadFile(id, destDir, onProgress) {
  const base = `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`
  let res = await fetch(base, { redirect: 'follow' })

  // Large files can still get the "can't scan for viruses" page; it carries a uuid to confirm with.
  if (isHtml(res)) {
    // Reading the body consumes it, so don't cancel this response afterwards.
    const page = await res.text()
    const uuid = page.match(/name="uuid"\s+value="([^"]+)"/)?.[1]
    if (!uuid) throw new Error(res.ok ? REFUSED_MESSAGE : `Google Drive returned HTTP ${res.status}`)
    res = await fetch(`${base}&uuid=${encodeURIComponent(uuid)}`, { redirect: 'follow' })
  }

  if (!res.ok || !res.body) throw new Error(`Google Drive returned HTTP ${res.status}`)
  if (isHtml(res)) {
    await res.body.cancel().catch(() => {})
    throw new Error(REFUSED_MESSAGE)
  }

  const name = filenameFromDisposition(res.headers.get('content-disposition')) ?? id
  return withFreePath(destDir, name, (dest) => responseToFile(res, dest, onProgress))
}

async function downloadFolder(id, destDir) {
  const { gdriveRemote, bins } = getConfig()
  if (!gdriveRemote) {
    throw new Error('Downloading Drive folders needs an rclone Google Drive remote. Set GDRIVE_REMOTE in .env.')
  }
  const name = (await folderName(id)) ?? id
  return withFreePath(destDir, name, async (dest) => {
    // connection-string syntax points the configured drive remote at this folder
    await runOrThrow(bins.rclone, ['copy', '--', `${gdriveRemote},root_folder_id=${id}:`, dest])
    return dest
  })
}

/** Best-effort folder name from the public folder page title ("Name - Google Drive"). */
async function folderName(id) {
  try {
    const res = await fetch(`https://drive.google.com/drive/folders/${id}`)
    if (!res.ok) return null
    const title = (await res.text()).match(/<title>([^<]*)<\/title>/)?.[1]
    const name = title?.replace(/\s*-\s*Google Drive\s*$/, '').trim()
    return name ? sanitizeFilename(decodeEntities(name)) : null
  } catch {
    return null
  }
}

function isHtml(res) {
  return (res.headers.get('content-type') ?? '').includes('text/html')
}

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
