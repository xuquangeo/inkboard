#!/usr/bin/env node
/**
 * Chrome native-messaging host for the Inkboard capture extension.
 *
 * Chrome owns the process. Messages are length-prefixed JSON on stdin/stdout.
 * Nothing else may be written to stdout.
 */
import { stdin, stdout } from 'node:process'

import { clipPage, lastBoardId, listCaptureBoards, saveClip } from '../lib/capture.js'

function send(message) {
  const body = Buffer.from(JSON.stringify(message))
  const header = Buffer.alloc(4)
  header.writeUInt32LE(body.length, 0)
  stdout.write(header)
  stdout.write(body)
}

async function handle(message) {
  const id = message?.id
  if (message?.type === 'preview') {
    const clip = clipPage(message.page)
    const boards = await listCaptureBoards()
    const saved = await lastBoardId()
    return {
      id,
      ok: true,
      thin: clip.thin,
      cards: clip.cards,
      boards,
      boardId: boards.some((board) => board.id === saved) ? saved : (boards[0]?.id ?? ''),
    }
  }
  if (message?.type === 'save') {
    const saved = await saveClip({ board: message.board, page: message.page })
    return { id, ...saved }
  }
  return { id, ok: false, error: '不认识这个请求。' }
}

let buffer = Buffer.alloc(0)
let queue = Promise.resolve()

stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  while (buffer.length >= 4) {
    const length = buffer.readUInt32LE(0)
    if (length <= 0 || length > 1_000_000) {
      send({ ok: false, error: '消息太大。' })
      process.exit(1)
    }
    if (buffer.length < 4 + length) return
    const raw = buffer.subarray(4, 4 + length).toString('utf8')
    buffer = buffer.subarray(4 + length)
    let message
    try {
      message = JSON.parse(raw)
    } catch {
      send({ ok: false, error: '消息不是 JSON。' })
      continue
    }
    queue = queue.then(async () => {
      try {
        send(await handle(message))
      } catch (error) {
        send({ id: message?.id, ok: false, error: error instanceof Error ? error.message : '没存上。' })
      }
    })
  }
})

stdin.on('end', () => {
  queue.finally(() => process.exit(0))
})
