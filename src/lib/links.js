/**
 * Parse a Telegram message link into { chatId, messageId }.
 *   https://t.me/somechannel/123      -> { chatId: 'somechannel', messageId: 123 }
 *   https://t.me/c/1956807784/123     -> { chatId: -1001956807784, messageId: 123 }
 *   https://t.me/somechannel/9/123    -> topic links: last segment is the message
 * Returns null when the text isn't a message link.
 */
export function parseTmeLink(text) {
  if (!text) return null
  let url
  try {
    url = new URL(text.trim())
  } catch {
    return null
  }
  if (!/^(www\.)?(t\.me|telegram\.me|telegram\.dog)$/i.test(url.hostname)) return null

  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 2) return null

  const messageId = Number(parts[parts.length - 1])
  if (!Number.isInteger(messageId) || messageId <= 0) return null

  if (parts[0] === 'c') {
    // private chat link: /c/<internal id>/[topic/]<msg>
    if (!/^\d+$/.test(parts[1] ?? '')) return null
    return { chatId: Number(`-100${parts[1]}`), messageId }
  }
  return { chatId: parts[0], messageId }
}

/** All message links found at the start of lines in a block of text (used by /forward). */
export function extractTmeLinks(text = '') {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('http'))
    .map(parseTmeLink)
    .filter(Boolean)
}

/** True only for text that parses as an absolute http: or https: URL. */
export function isHttpUrl(text) {
  try {
    const { protocol } = new URL(text)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}
