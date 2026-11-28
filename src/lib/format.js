/** Human-readable byte size, e.g. 1536 -> "1.50KiB" (same output as the old Python size_h). */
export function sizeH(size, decimals = 2) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let unit = units[0]
  for (unit of units) {
    if (size < 1024) return `${size.toFixed(decimals)}${unit}`
    size /= 1024
  }
  return `${size.toFixed(decimals)}${unit}`
}

/**
 * Human-readable duration, e.g. 3725 -> "1h 02m 05s".
 * Unlike the old Python time_h, durations of a day or more keep the day count
 * instead of silently wrapping (OS uptime was wrong after 24h).
 */
export function timeH(seconds) {
  seconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const days = Math.floor(seconds / 86400)
  seconds %= 86400
  const hours = Math.floor(seconds / 3600)
  seconds %= 3600
  const minutes = Math.floor(seconds / 60)
  seconds %= 60
  const pad = (n) => String(n).padStart(2, '0')
  if (days) return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
  if (hours) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
  if (minutes) return `${pad(minutes)}m ${pad(seconds)}s`
  return `${pad(seconds)}s`
}

/** Text after the first space of a command message ("/up my file.mkv" -> "my file.mkv"). */
export function argText(text = '') {
  const i = text.indexOf(' ')
  return i === -1 ? '' : text.slice(i + 1).trim()
}

/** Filename from a Content-Disposition header, or null. Handles RFC 5987 filename*=. */
export function filenameFromDisposition(header) {
  if (!header) return null
  const star = header.match(/filename\*\s*=\s*(?:UTF-8|utf-8)?'[^']*'([^;]+)/)
  if (star) {
    try {
      return sanitizeFilename(decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')))
    } catch {
      // fall through to the plain filename= form
    }
  }
  const plain = header.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/)
  if (plain) return sanitizeFilename((plain[1] ?? plain[2]).trim())
  return null
}

/** Strip path separators and characters invalid on Windows so a remote name can't escape the download dir. */
export function sanitizeFilename(name) {
  const cleaned = String(name)
    .replace(/[/\\]/g, '_')
    .replace(/[<>:"|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+$/, '_')
    .trim()
  return cleaned || 'download'
}
