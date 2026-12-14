export const OWNER_ONLY_MESSAGE = 'This command is owner-only.'

/**
 * True when the message was sent by a user (not a group, channel or anonymous
 * admin) whose ID is in `ownerIds`. The chat the message was sent in never counts.
 */
export function isOwner(msg, ownerIds) {
  const sender = msg.sender
  return sender?.type === 'user' && ownerIds.has(sender.id)
}

/** Wrap a (tg, msg) handler so only owners can run it; everyone else gets OWNER_ONLY_MESSAGE. */
export function ownerOnly(handler, ownerIds) {
  const owners = new Set(ownerIds)
  return async (tg, msg) => {
    if (!isOwner(msg, owners)) {
      await msg.replyText(OWNER_ONLY_MESSAGE)
      return
    }
    return handler(tg, msg)
  }
}
