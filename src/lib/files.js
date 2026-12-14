import { existsSync } from 'node:fs'
import path from 'node:path'

// Paths handed out to downloads that are still running, so two concurrent
// downloads of the same name never pick the same file (or the same .part).
const reserved = new Set()

/** "video.mp4", 2 -> "video (2).mp4"; "README", 1 -> "README (1)". */
export function numberedName(name, n) {
  const ext = path.extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  return `${stem} (${n})${ext}`
}

/**
 * Reserve a path in `dir` for `name` that no existing file, `.part` file or
 * running download uses: "video.mp4", then "video (1).mp4", "video (2).mp4"...
 * The check and the reservation are synchronous, so concurrent callers can't
 * race. Call release() once the download has finished or failed.
 */
export function reserveFreePath(dir, name) {
  for (let n = 0; ; n++) {
    const candidate = path.join(dir, n === 0 ? name : numberedName(name, n))
    if (reserved.has(candidate) || existsSync(candidate) || existsSync(`${candidate}.part`)) continue
    reserved.add(candidate)
    return { path: candidate, release: () => reserved.delete(candidate) }
  }
}

/** Run `fn(freePath)` with a reserved free path for `name` in `dir`, releasing it afterwards. */
export async function withFreePath(dir, name, fn) {
  const { path: p, release } = reserveFreePath(dir, name)
  try {
    return await fn(p)
  } finally {
    release()
  }
}
