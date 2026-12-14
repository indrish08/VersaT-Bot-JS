import { withFreePath } from '../lib/files.js'
import { filenameFromDisposition, sanitizeFilename } from '../lib/format.js'
import { responseToFile } from '../lib/http.js'

/** Filename for a direct download: Content-Disposition first, then the last URL path segment. */
export function nameFromUrl(url) {
  try {
    const segment = new URL(url).pathname.split('/').filter(Boolean).pop()
    if (!segment) return null
    try {
      return sanitizeFilename(decodeURIComponent(segment))
    } catch {
      return sanitizeFilename(segment)
    }
  } catch {
    return null
  }
}

/** Download an http(s) URL into destDir. Returns the saved path; throws on HTTP errors. Replaces wget. */
export async function downloadDirect(url, destDir, onProgress) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim())

  const name =
    filenameFromDisposition(res.headers.get('content-disposition')) ??
    nameFromUrl(res.url) ??
    nameFromUrl(url) ??
    `download_${Date.now()}`

  return withFreePath(destDir, name, (dest) => responseToFile(res, dest, onProgress))
}
