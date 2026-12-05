/**
 * Turn one web page into one or two whiteboard cards and store them.
 *
 * The browser extension cannot write ~/.dsh itself. It sends the page here,
 * and this module writes the same document the whiteboard already uses.
 */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { dedupeCards, placeCards } from './intake.js'
import { boardSummary } from './query.js'
import { inkboardHome, readSanitized, updateDocument } from './store.js'

const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
const MAX_IMAGE_BYTES = 1_500_000

function clean(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function pointsFrom(text) {
  const noise = /cookie|隐私政策|版权所有|all rights reserved|登录后|立即订阅|打开 App/i
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n+|(?<=[。！？.!?])\s+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 18 && line.length <= 180)
    .filter((line) => !noise.test(line))
    .filter((line) => (line.match(/[|·•]/g) || []).length < 3)
    .filter((line, index, all) => all.indexOf(line) === index)
    .slice(0, 4)
}

/**
 * Build at most two cards from a page. The first keeps the link and the
 * useful sentences. A second card is added only when the user selected text
 * that is not already the whole summary.
 */
export function clipPage(input) {
  const url = clean(input?.url, 500)
  const title = clean(input?.title, 180) || hostOf(url) || '未命名页面'
  const selection = clean(input?.selection, 1200)
  const points = pointsFrom(input?.text)
  const site = hostOf(url)
  const sourceLine = url === '' ? '' : `来源：${url}`
  const figure = Array.isArray(input?.images) ? input.images[0] : null
  const caption = clean(figure?.caption || figure?.alt, 180)
  const lines = [
    sourceLine,
    site === '' ? '' : `站点：${site}`,
    caption === '' ? '' : `图注：${caption}`,
    points.length === 0 ? '' : '要点：',
    ...points.map((point) => `- ${point}`),
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '')
  const summary = lines.join('\n').trim()
  const cards = [{ title: title.slice(0, 80), body: summary || sourceLine || title }]
  const alreadyThere = selection !== '' && summary.includes(selection.slice(0, 40))
  if (selection.length >= 12 && !alreadyThere) {
    cards.push({
      title: `摘录 · ${title.slice(0, 36)}`,
      body: [selection, sourceLine].filter((line) => line !== '').join('\n\n'),
    })
  }
  return {
    url,
    title,
    site,
    thin: points.length === 0 && selection === '',
    cards: cards.slice(0, 2),
    image: figure && typeof figure.url === 'string' ? figure : null,
  }
}

export async function listCaptureBoards() {
  const doc = await readSanitized()
  if (doc === null) return []
  return boardSummary(doc)
    .filter((board) => board.id !== 'sys-changelog' && board.parentId !== null)
    .map((board) => ({ id: board.id, title: board.title, path: board.path, depth: board.depth }))
}

function lastFile() {
  return join(inkboardHome(), 'inkboard', 'capture.json')
}

export async function lastBoardId() {
  try {
    const saved = JSON.parse(await readFile(lastFile(), 'utf8'))
    return typeof saved.boardId === 'string' ? saved.boardId : ''
  } catch {
    return ''
  }
}

async function rememberBoard(boardId) {
  await mkdir(join(inkboardHome(), 'inkboard'), { recursive: true, mode: 0o700 })
  await writeFile(lastFile(), JSON.stringify({ boardId }), { encoding: 'utf8', mode: 0o600 })
}

function mimeOf(buffer) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.length >= 6 && (buffer.toString('ascii', 0, 6) === 'GIF87a' || buffer.toString('ascii', 0, 6) === 'GIF89a')) return 'image/gif'
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return ''
}

async function saveImage(image) {
  const rawUrl = typeof image?.url === 'string' ? image.url : ''
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  const response = await fetch(parsed, {
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
    headers: { 'user-agent': 'InkboardCapture/1.0' },
  })
  if (!response.ok) return null
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null
  const mime = mimeOf(bytes)
  if (mime === '') return null
  const id = `img${randomBytes(8).toString('hex')}`
  const dir = join(inkboardHome(), 'inkboard', 'images')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(join(dir, `${id}.${IMAGE_EXT[mime]}`), bytes, { mode: 0o600 })
  return { id, mime, w: 0, h: 0 }
}

/** Save the clipped page onto one board. Re-saving the same text does not duplicate it. */
export async function saveClip(input) {
  const clip = clipPage(input.page ?? input)
  const doc = await readSanitized()
  if (doc === null) throw new Error('还没有白板数据。先在智慧白板里打开一次。')
  const boards = await listCaptureBoards()
  const query = String(input.board ?? '').trim()
  const remembered = query === '' ? await lastBoardId() : ''
  const board = boards.find((item) => item.id === query || item.path === query || item.title === query)
    ?? boards.find((item) => item.id === remembered)
  if (board === undefined || board === null) throw new Error('先选一块白板。')
  const target = doc.boards.find((item) => item.id === board.id)
  if (target === undefined) throw new Error('没找到这块白板。')
  const { fresh, skipped } = dedupeCards(clip.cards, target.cards)
  const placed = placeCards(fresh, target).map((card) => ({
    ...card,
    w: 260,
    h: Math.min(280, 140 + Math.ceil(card.body.length / 42) * 16),
  }))
  let image = null
  if (placed.length > 0 && clip.image !== null) {
    try {
      image = await saveImage(clip.image)
    } catch {
      image = null
    }
  }
  const site = clip.site || '网页'
  const cards = placed.map((card, index) => ({
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'note',
    boardId: '',
    shape: 'rect',
    title: card.title,
    body: card.body,
    color: index === 0 ? 'yellow' : 'white',
    x: card.x,
    y: card.y,
    w: card.w,
    h: card.h,
    mentions: [],
    images: index === 0 && image !== null ? [image] : [],
    type: '',
    questionLevel: '',
    parentQuestionId: '',
    modelLevel: '',
    facet: '',
    source: { title: site.slice(0, 200), loc: '网页摘录' },
  }))
  if (cards.length > 0) {
    await updateDocument((current) => {
      const found = current.boards.find((item) => item.id === board.id)
      if (found !== undefined) found.cards.push(...cards)
    })
    await rememberBoard(board.id)
  }
  return {
    ok: true,
    boardId: board.id,
    boardTitle: board.title,
    boardPath: board.path,
    created: cards.length,
    skipped,
    thin: clip.thin,
    titles: cards.map((card) => card.title),
    image: image !== null,
  }
}
