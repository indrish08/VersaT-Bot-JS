import { html } from '@mtcute/node'
import { sizeH, timeH } from './format.js'

const BAR = 15

/** Builds the progress message (same layout as the old Python bot). Pure, so it's unit-testable. */
export function progressText({ type, fileName, current, total, elapsedMs }) {
  const secs = elapsedMs / 1000
  const speed = secs > 0 ? current / secs : 0
  const filled = total > 0 ? Math.min(BAR, Math.floor((current * BAR) / total)) : 0
  const pct = total > 0 ? Math.min(100, (current * 100) / total) : 0
  const eta = speed > 0 && total > 0 ? (total - current) / speed : 0
  return html`<b>${type}loading...</b>
<b>File Name :</b> <code>${fileName}</code>
[${'▣'.repeat(filled)}${'▢'.repeat(BAR - filled)}] ${pct.toFixed(2)}%
<b>Progress :</b> ${sizeH(current)} of ${sizeH(total)}
<b>Speed :</b> ${sizeH(speed)}/s
<b>Elapsed :</b> ${timeH(secs)}
<b>ETA :</b> ${timeH(eta)}`
}

/**
 * Returns a (current, total) callback for mtcute's progressCallback that edits
 * `statusMsg` at most once per `intervalMs`. Edit failures (message not
 * modified, flood wait, message deleted) are swallowed so they can never abort
 * the transfer itself.
 */
export function createProgress(tg, statusMsg, { type, fileName, intervalMs = 8000 }) {
  const start = Date.now()
  let lastEdit = 0
  let editing = false
  let finished = false

  return (current, total) => {
    if (!total || total < 0) return
    const now = Date.now()
    const done = current >= total
    if (finished) return
    // intermediate updates are skipped while an edit is in flight; the final one always goes out
    if (!done && (editing || now - lastEdit < intervalMs)) return
    if (done) finished = true

    lastEdit = now
    editing = true
    tg.editMessage({
      message: statusMsg,
      text: progressText({ type, fileName, current, total, elapsedMs: now - start }),
    })
      .catch(() => {})
      .finally(() => {
        editing = false
      })
  }
}
