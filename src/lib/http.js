import { createWriteStream } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/**
 * Stream a fetch Response body to `dest`. Writes to `<dest>.part` and renames
 * on success so a failed download never leaves a truncated file behind.
 * `onProgress(current, total)` is called as bytes arrive (total is 0 if unknown).
 */
export async function responseToFile(res, dest, onProgress) {
  // fetch transparently decompresses, so for encoded bodies Content-Length is the
  // compressed size and can't be used as the total
  const encoding = (res.headers.get('content-encoding') ?? 'identity').toLowerCase()
  const total = encoding === 'identity' ? Number(res.headers.get('content-length')) || 0 : 0
  let current = 0
  const counter = new Transform({
    transform(chunk, _enc, cb) {
      current += chunk.length
      // with an unknown total, intermediate progress is skipped (the callback ignores total=0)
      onProgress?.(current, total)
      cb(null, chunk)
    },
  })

  const tmp = `${dest}.part`
  try {
    await pipeline(Readable.fromWeb(res.body), counter, createWriteStream(tmp))
    await rename(tmp, dest)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
  onProgress?.(current, current)
  return dest
}
