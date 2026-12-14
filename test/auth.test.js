import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OWNER_ONLY_MESSAGE, isOwner, ownerOnly } from '../src/lib/auth.js'

const OWNER = 111
const MEMBER = 222
const GROUP = -1001956807784

function fakeMsg(sender, chatId = GROUP) {
  const replies = []
  return { sender, chat: { id: chatId }, replies, replyText: async (t) => replies.push(t) }
}
const user = (id) => ({ type: 'user', id })

test('isOwner checks the sender user ID only', () => {
  const owners = new Set([OWNER, GROUP])
  assert.equal(isOwner(fakeMsg(user(OWNER)), owners), true)
  assert.equal(isOwner(fakeMsg(user(MEMBER)), owners), false, 'an allowed chat is not enough')
  assert.equal(isOwner(fakeMsg({ type: 'chat', id: GROUP }), owners), false, 'a chat sender is never an owner')
  assert.equal(isOwner(fakeMsg(undefined), owners), false)
})

test('ownerOnly runs the handler for owners and refuses group members', async () => {
  let ran = 0
  const handler = ownerOnly(async () => ran++, [OWNER])

  const member = fakeMsg(user(MEMBER))
  await handler({}, member)
  assert.equal(ran, 0)
  assert.deepEqual(member.replies, [OWNER_ONLY_MESSAGE])
  assert.equal(OWNER_ONLY_MESSAGE, 'This command is owner-only.')

  const owner = fakeMsg(user(OWNER))
  await handler({}, owner)
  assert.equal(ran, 1)
  assert.deepEqual(owner.replies, [])
})

test('ownerOnly with no owners refuses everyone', async () => {
  let ran = 0
  const msg = fakeMsg(user(OWNER))
  await ownerOnly(async () => ran++, [])({}, msg)
  assert.equal(ran, 0)
  assert.deepEqual(msg.replies, [OWNER_ONLY_MESSAGE])
})
