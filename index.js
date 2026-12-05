/**
 * Host half of Inkboard: a tiny durable store for the whiteboard document.
 *
 * The browser keeps one JSON document; this Host plugin serves it at
 * `/api/inkboard/state` and writes it atomically under `$DSH_HOME/inkboard/`.
 * The client also mirrors the document to localStorage, so the board remains
 * editable when the HTTP store is unavailable.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { dedupeCards, parseIntake, placeCards } from './lib/intake.js'
import { getGetnote, getGithub, getWereadKey, githubPulls, getnotePulls, isGetnoteClient, isGetnoteKey, isGithubToken, markGetnotePull, markGithubPull, markWereadPull, parseGetnotePaste, setGetnote, setGithub, setWereadKey, sourceStatus, wereadPulls } from './lib/sources.js'
import { GithubError, listRepos, repoNotes, verifyGithub } from './lib/github.js'
import { GetnoteError, isAudioNote, listNotes, listTopics, noteDetail, topicNotes } from './lib/getnote.js'
import { WereadError, bookNotes, listNotebooks, verifyKey } from './lib/weread.js'
import { renderMarkdown } from './lib/markdown.js'
import { zipFiles } from './lib/zip.js'

/** The one route this plugin owns. */
const ROUTE = '/api/inkboard/state'
const IMAGE_ROUTE = '/api/inkboard/image'
const IMAGE_PREFIX = '/api/inkboard/image'
const HEPTA_ROUTE = '/api/inkboard/heptabase'
const EXPORT_ROUTE = '/api/inkboard/export'
const OBSIDIAN_ROUTE = '/api/inkboard/obsidian'
const INTAKE_ROUTE = '/api/inkboard/intake'
const SOURCES_ROUTE = '/api/inkboard/sources'
const WEREAD_PREFIX = '/api/inkboard/sources/weread'
const GETNOTE_PREFIX = '/api/inkboard/sources/getnote'
const GITHUB_PREFIX = '/api/inkboard/sources/github'
const SPEECH_ROUTE = '/api/inkboard/speech'
const ASSISTANT_ROUTE = '/api/inkboard/assistant'

/** Imported documents can be large; keep a hard ceiling rather than a small one. */
const MAX_BODY_BYTES = 64 * 1024 * 1024

/** Board and card caps after an import. */
const MAX_BOARDS = 2000

const COLORS = new Set(['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'])
const SHAPES = new Set(['rect', 'square', 'ellipse', 'triangle'])
const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
const IMAGE_ID = /^img[a-f0-9]{16}$/
const MAX_CARD_IMAGES = 6
const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const CARD_TYPES = new Set(['', 'question', 'thinking', 'model', 'person', 'concept', 'persuasion'])
const QUESTION_LEVELS = new Set(['', 'basic', 'specific'])
const QUESTION_KINDS = new Set(['', 'what', 'why', 'how', 'whether'])
const MODEL_LEVELS = new Set(['', 'experience', 'method', 'principle', 'philosophy'])
const FACETS = new Set(['', 'feel', 'reason'])
const RELS = new Set(['', 'belongs', 'similar', 'answers', 'placed', 'proposes', 'supports', 'mentions'])
const FIGURE_TEMPLATES = {
  'matrix-2': ['q1', 'q2', 'q3', 'q4'],
  'pyramid-3': ['l1', 'l2', 'l3'],
  'pyramid-4': ['l1', 'l2', 'l3', 'l4'],
  triangle: ['a', 'b', 'c'],
  mindmap: ['root', 'b1', 'b2', 'b3', 'b4'],
}

/** Vaults the Obsidian desktop app has registered on this machine. */
function obsidianVaults() {
  const base = process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'obsidian')
    : process.platform === 'win32'
      ? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'obsidian')
      : join(homedir(), '.config', 'obsidian')
  try {
    const raw = JSON.parse(readFileSync(join(base, 'obsidian.json'), 'utf8'))
    const vaults = []
    for (const item of Object.values(raw?.vaults ?? {})) {
      const path = typeof item?.path === 'string' ? item.path : ''
      if (path === '' || !existsSync(path)) continue
      vaults.push({ path, name: basename(path) })
    }
    return vaults
  } catch {
    return []
  }
}

/** Keep the target inside the vault: no absolute paths, no `..` segments. */
function safeFolder(input) {
  const parts = String(input ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .map((part) => part.replace(/[\\:*?"<>|\u0000-\u001f]/g, '-').slice(0, 60))
    .filter((part) => part !== '')
  return parts.length === 0 ? 'Inkboard' : parts.join('/')
}

function objectOf(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null
}

function textOf(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function finiteOf(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function bounded(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function idOf(value, fallback) {
  const text = textOf(value, 80).trim()
  return text === '' ? fallback : text
}

/** Keep only image references a note card may store. Bytes live beside the document, not inside it. */
function sanitizeImages(raw) {
  if (!Array.isArray(raw)) return []
  const images = []
  const seen = new Set()
  for (const item of raw.slice(0, MAX_CARD_IMAGES)) {
    const input = objectOf(item)
    if (input === null) continue
    const id = textOf(input.id, 32)
    if (!IMAGE_ID.test(id) || seen.has(id)) continue
    const mime = textOf(input.mime, 20)
    if (!IMAGE_MIME.has(mime)) continue
    seen.add(id)
    images.push({
      id,
      mime,
      w: bounded(Math.round(finiteOf(input.w, 0)), 0, 20000),
      h: bounded(Math.round(finiteOf(input.h, 0)), 0, 20000),
    })
  }
  return images
}

function mimeOf(buffer) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.length >= 6 && (buffer.toString('ascii', 0, 6) === 'GIF87a' || buffer.toString('ascii', 0, 6) === 'GIF89a')) return 'image/gif'
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return ''
}

function imageSize(buffer, mime) {
  try {
    if (mime === 'image/png' && buffer.length >= 24) return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) }
    if (mime === 'image/gif' && buffer.length >= 10) return { w: buffer.readUInt16LE(6), h: buffer.readUInt16LE(8) }
    if (mime === 'image/webp' && buffer.length >= 30) {
      const format = buffer.toString('ascii', 12, 16)
      if (format === 'VP8 ') return { w: buffer.readUInt16LE(26) & 0x3fff, h: buffer.readUInt16LE(28) & 0x3fff }
      if (format === 'VP8L') {
        const bits = buffer.readUInt32LE(21)
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }
      }
      if (format === 'VP8X') return { w: 1 + buffer.readUIntLE(24, 3), h: 1 + buffer.readUIntLE(27, 3) }
    }
    if (mime === 'image/jpeg') {
      let offset = 2
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) break
        const marker = buffer[offset + 1]
        if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue }
        const size = buffer.readUInt16BE(offset + 2)
        if (size < 2) break
        if (marker >= 0xc0 && marker <= 0xc3) return { w: buffer.readUInt16BE(offset + 7), h: buffer.readUInt16BE(offset + 5) }
        offset += 2 + size
      }
    }
  } catch (_) {}
  return { w: 0, h: 0 }
}

function oneOf(value, allowed, fallback = '') {
  return allowed.has(value) ? value : fallback
}

function sanitizeSource(raw) {
  const input = objectOf(raw)
  if (input === null) return { title: '', loc: '' }
  return { title: textOf(input.title, 200), loc: textOf(input.loc, 120) }
}

function emptyMeta() {
  return {
    type: '',
    questionLevel: '',
    questionKind: '',
    parentQuestionId: '',
    modelLevel: '',
    facet: '',
    source: { title: '', loc: '' },
  }
}

/** Keep only the type fields that belong on this card. */
function sanitizeMeta(raw, kind) {
  if (kind !== 'note') return emptyMeta()
  const input = objectOf(raw) ?? {}
  const type = oneOf(input.type, CARD_TYPES)
  return {
    type,
    questionLevel: type === 'question' ? oneOf(input.questionLevel, QUESTION_LEVELS) : '',
    questionKind: type === 'question' ? oneOf(input.questionKind, QUESTION_KINDS) : '',
    parentQuestionId: type === 'question' ? textOf(input.parentQuestionId, 80) : '',
    modelLevel: type === 'model' ? oneOf(input.modelLevel, MODEL_LEVELS) : '',
    facet: type === 'persuasion' ? oneOf(input.facet, FACETS) : '',
    source: sanitizeSource(input.source),
  }
}

function sanitizeFigures(raw, cardIds) {
  if (!Array.isArray(raw)) return []
  const figures = []
  const used = new Set()
  for (const item of raw.slice(0, 200)) {
    const input = objectOf(item)
    if (input === null) continue
    const template = FIGURE_TEMPLATES[input.template] === undefined ? '' : input.template
    if (template === '') continue
    const id = idOf(input.id, randomUUID())
    if (used.has(id)) continue
    used.add(id)
    const keys = FIGURE_TEMPLATES[template]
    const slots = {}
    const source = objectOf(input.slots) ?? {}
    for (const key of keys) {
      const slot = objectOf(source[key]) ?? {}
      const cardId = textOf(slot.cardId, 80)
      slots[key] = {
        label: textOf(slot.label, 80),
        cardId: cardIds.has(cardId) ? cardId : '',
      }
    }
    const preset = template === 'matrix-2'
      ? { w: 640, h: 480 }
      : template === 'pyramid-3'
        ? { w: 520, h: 460 }
        : template === 'pyramid-4'
          ? { w: 560, h: 520 }
          : input.template === 'mindmap'
        ? { w: 760, h: 420 }
        : { w: 480, h: 420 }
    figures.push({
      id,
      template,
      title: textOf(input.title, 120),
      x: bounded(finiteOf(input.x, 80), -100_000, 100_000),
      y: bounded(finiteOf(input.y, 60), -100_000, 100_000),
      w: bounded(finiteOf(input.w, preset.w), 280, 1800),
      h: bounded(finiteOf(input.h, preset.h), 220, 1600),
      slots,
    })
  }
  return figures
}

function sanitizeLibrary(raw) {
  if (!Array.isArray(raw)) return []
  const items = []
  const used = new Set()
  for (const item of raw.slice(0, 100)) {
    const input = objectOf(item)
    if (input === null || FIGURE_TEMPLATES[input.template] === undefined) continue
    const id = idOf(input.id, randomUUID())
    if (used.has(id)) continue
    used.add(id)
    const slots = {}
    const source = objectOf(input.slots) ?? {}
    for (const key of FIGURE_TEMPLATES[input.template]) {
      const slot = objectOf(source[key]) ?? {}
      slots[key] = { label: textOf(slot.label, 80) }
    }
    items.push({ id, title: textOf(input.title, 120), template: input.template, slots })
  }
  return items
}

/** Rebuild one card from untrusted input. */
function sanitizeTagGroups(raw) {
  if (!Array.isArray(raw)) return []
  const groups = []
  const groupIds = new Set()
  const names = new Set()
  const tags = []
  const tagIds = new Set()
  for (const item of raw.slice(0, 200)) {
    const input = objectOf(item)
    if (input === null) continue
    const id = idOf(input.id, '')
    const name = textOf(input.name, 40).trim()
    if (id === '' || name === '' || groupIds.has(id) || names.has(name)) continue
    groupIds.add(id)
    names.add(name)
    groups.push({ id, name })
  }
  for (const item of raw.slice(0, 400)) {
    const input = objectOf(item)
    if (input === null || !Array.isArray(input.tags)) continue
    for (const tag of input.tags.slice(0, 80)) {
      const value = objectOf(tag)
      if (value === null) continue
      const id = idOf(value.id, '')
      const name = textOf(value.name, 40).trim()
      const key = name.toLocaleLowerCase()
      if (id === '' || name === '' || tagIds.has(id) || names.has(key)) continue
      tagIds.add(id)
      names.add(key)
      tags.push({ id, name, groupId: groupIds.has(value.groupId) ? value.groupId : '' })
    }
  }
  return [
    ...groups.map((group) => ({ ...group, tags: tags.filter((tag) => tag.groupId === group.id) })),
    ...(tags.some((tag) => tag.groupId === '') ? [{ id: '', name: '', tags: tags.filter((tag) => tag.groupId === '') }] : []),
  ]
}

function knownTagIds(groups) {
  return new Set(groups.flatMap((group) => group.tags.map((tag) => tag.id)))
}

function sanitizeCard(raw, fallbackId, tagIds = new Set()) {
  const input = objectOf(raw)
  if (input === null) return null
  const kind = input.kind === 'board' ? 'board' : input.kind === 'shape' ? 'shape' : 'note'
  const limits = kind === 'board'
    ? { minW: 220, minH: 160, maxW: 1680, maxH: 1400, w: 380, h: 320 }
    : kind === 'shape'
      ? { minW: 28, minH: 28, maxW: 1600, maxH: 1600, w: 120, h: 120 }
      : { minW: 120, minH: 64, maxW: 900, maxH: 1000, w: 210, h: 110 }
  return {
    id: idOf(input.id, fallbackId),
    kind,
    boardId: kind === 'board' ? textOf(input.boardId, 80) : '',
    shape: kind === 'shape' && SHAPES.has(input.shape) ? input.shape : 'rect',
    title: textOf(input.title, 300),
    body: textOf(input.body, 80_000),
    color: COLORS.has(input.color) ? input.color : (kind === 'shape' ? 'blue' : 'white'),
    x: bounded(finiteOf(input.x, 40), -100_000, 100_000),
    y: bounded(finiteOf(input.y, 40), -100_000, 100_000),
    w: bounded(finiteOf(input.w, limits.w), limits.minW, limits.maxW),
    h: bounded(finiteOf(input.h, limits.h), limits.minH, limits.maxH),
    mentions: Array.isArray(input.mentions)
      ? Array.from(new Set(input.mentions.filter((id) => typeof id === 'string' && id.length <= 80).slice(0, 100)))
      : [],
    images: kind === 'shape' ? [] : sanitizeImages(input.images).slice(0, kind === 'board' ? 1 : MAX_CARD_IMAGES),
    tags: kind === 'shape' ? [] : Array.from(new Set((Array.isArray(input.tags) ? input.tags : []).filter((id) => tagIds.has(id)))).slice(0, 12),
    ...sanitizeMeta(input, kind),
  }
}

function sanitizeGroups(raw, cardIds) {
  if (!Array.isArray(raw)) return []
  const groups = []
  const used = new Set()
  const taken = new Set()
  for (const item of raw.slice(0, 200)) {
    const input = objectOf(item)
    if (input === null) continue
    const id = idOf(input.id, randomUUID())
    if (used.has(id)) continue
    const cardList = []
    const source = Array.isArray(input.cardIds) ? input.cardIds : []
    for (const cardId of source.slice(0, 200)) {
      const clean = textOf(cardId, 80)
      if (clean === '' || !cardIds.has(clean) || taken.has(clean)) continue
      taken.add(clean)
      cardList.push(clean)
    }
    used.add(id)
    groups.push({
      id,
      title: textOf(input.title, 80),
      color: COLORS.has(input.color) ? input.color : 'blue',
      cardIds: cardList,
      parentId: textOf(input.parentId, 80),
    })
  }
  const ids = new Set(groups.map((group) => group.id))
  for (const group of groups) {
    if (group.parentId === group.id || !ids.has(group.parentId)) group.parentId = ''
  }
  for (const group of groups) {
    const seen = new Set([group.id])
    let cursor = group.parentId
    while (cursor !== '') {
      if (seen.has(cursor)) {
        group.parentId = ''
        break
      }
      seen.add(cursor)
      const parent = groups.find((item) => item.id === cursor)
      cursor = parent === undefined ? '' : parent.parentId
    }
  }
  const depthOf = (group) => {
    let depth = 1
    let cursor = group.parentId
    while (cursor !== '' && depth < 4) {
      depth += 1
      const parent = groups.find((item) => item.id === cursor)
      cursor = parent === undefined ? '' : parent.parentId
    }
    return depth
  }
  for (const group of groups) {
    if (depthOf(group) > 3) group.parentId = ''
  }
  return groups.filter((group) => group.cardIds.length > 0 || groups.some((item) => item.parentId === group.id))
}

/** Rebuild one whiteboard, keeping only edges whose ends survive. */
function sanitizeBoard(raw, fallbackId, tagIds = new Set()) {
  const input = objectOf(raw)
  if (input === null) return null
  const cards = []
  const usedCards = new Set()
  for (const item of Array.isArray(input.cards) ? input.cards.slice(0, 1_000) : []) {
    const card = sanitizeCard(item, randomUUID(), tagIds)
    if (card === null || usedCards.has(card.id)) continue
    usedCards.add(card.id)
    cards.push(card)
  }
  const edges = []
  const usedEdges = new Set()
  for (const item of Array.isArray(input.edges) ? input.edges.slice(0, 2_000) : []) {
    const edge = objectOf(item)
    if (edge === null) continue
    const from = textOf(edge.from, 80)
    const to = textOf(edge.to, 80)
    if (from === to || !usedCards.has(from) || !usedCards.has(to)) continue
    const id = idOf(edge.id, randomUUID())
    if (usedEdges.has(id)) continue
    usedEdges.add(id)
    edges.push({
      id,
      from,
      to,
      rel: oneOf(edge.rel, RELS),
      color: typeof edge.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(edge.color) ? edge.color : '#8a919c',
      width: edge.width === 1 || edge.width === 2 || edge.width === 3 ? edge.width : 2,
      arrow: edge.arrow === 'none' || edge.arrow === 'both' ? edge.arrow : 'end',
      curve: edge.curve === 'straight' ? 'straight' : 'curved',
      dashed: edge.dashed === true,
    })
  }
  const view = objectOf(input.view) ?? {}
  return {
    id: idOf(input.id, fallbackId),
    parentId: textOf(input.parentId, 80) || null,
    title: textOf(input.title, 120).trim() || '白板',
    cards,
    edges,
    view: {
      x: bounded(finiteOf(view.x, 24), -100_000, 100_000),
      y: bounded(finiteOf(view.y, 24), -100_000, 100_000),
      zoom: bounded(finiteOf(view.zoom, 1), 0.35, 2.5),
    },
    figures: sanitizeFigures(input.figures, usedCards),
    strokes: sanitizeStrokes(input.strokes),
    groups: sanitizeGroups(input.groups, usedCards),
  }
}

function sanitizeStrokes(raw) {
  if (!Array.isArray(raw)) return []
  const strokes = []
  for (const item of raw.slice(0, 400)) {
    const input = objectOf(item)
    if (input === null || !Array.isArray(input.points)) continue
    const points = []
    for (const point of input.points.slice(0, 800)) {
      const value = objectOf(point)
      if (value === null) continue
      points.push({
        x: bounded(finiteOf(value.x, 0), -100_000, 100_000),
        y: bounded(finiteOf(value.y, 0), -100_000, 100_000),
      })
    }
    if (points.length < 2) continue
    const tool = ['pen', 'line', 'arrow', 'rect', 'ellipse'].includes(input.tool) ? input.tool : 'pen'
    strokes.push({ id: idOf(input.id, randomUUID()), tool, points })
  }
  return strokes
}

/** Validate the whole document and return the stored shape, or null. */
export function sanitizeDocument(raw) {
  const input = objectOf(raw)
  if (input === null || input.version !== 1 || !Array.isArray(input.boards)) return null
  const tagGroups = sanitizeTagGroups(input.tagGroups)
  const tagIds = knownTagIds(tagGroups)
  const boards = []
  const usedBoards = new Set()
  for (const item of input.boards.slice(0, MAX_BOARDS)) {
    const board = sanitizeBoard(item, randomUUID(), tagIds)
    if (board === null || usedBoards.has(board.id)) continue
    usedBoards.add(board.id)
    boards.push(board)
  }
  if (boards.length === 0) return null
  const byId = new Map(boards.map((board) => [board.id, board]))
  for (const board of boards) {
    let parent = board.parentId
    if (parent === null || parent === board.id || !byId.has(parent)) {
      board.parentId = null
      continue
    }
    const seen = new Set([board.id])
    let cursor = parent
    let valid = true
    while (cursor !== null) {
      if (seen.has(cursor)) { valid = false; break }
      seen.add(cursor)
      const ancestor = byId.get(cursor)
      if (ancestor === undefined) { valid = false; break }
      cursor = ancestor.parentId
    }
    if (!valid) board.parentId = null
  }
  if (!boards.some((board) => board.parentId === null)) boards[0].parentId = null
  for (const board of boards) {
    const cards = board.cards.filter((card) => {
      if (card.kind !== 'board') return true
      const target = byId.get(card.boardId)
      return target !== undefined && target.parentId === board.id
    })
    if (cards.length === board.cards.length) continue
    const ids = new Set(cards.map((card) => card.id))
    board.cards = cards
    board.edges = board.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
  }
  const requested = textOf(input.activeBoardId, 80)
  const activeBoardId = usedBoards.has(requested) ? requested : boards[0].id
  const requestedRoot = textOf(input.rootId, 80)
  const rootId = usedBoards.has(requestedRoot) ? requestedRoot : null
  const validCardIds = new Set(boards.flatMap((item) => item.cards.map((card) => card.id)))
  for (const item of boards) {
    for (const card of item.cards) {
      if (!Array.isArray(card.mentions)) continue
      card.mentions = card.mentions.filter((id) => id !== card.id && validCardIds.has(id))
    }
    const localIds = new Set(item.cards
      .filter((card) => card.kind === 'note' || card.kind === 'board')
      .map((card) => card.id))
    const claimed = new Set()
    for (let index = item.figures.length - 1; index >= 0; index -= 1) {
      const figure = item.figures[index]
      for (const key of Object.keys(figure.slots)) {
        const cardId = figure.slots[key].cardId
        if (cardId === '' || !localIds.has(cardId) || claimed.has(cardId)) {
          figure.slots[key].cardId = ''
          continue
        }
        claimed.add(cardId)
      }
    }
  }
  const questions = new Map()
  for (const item of boards) {
    for (const card of item.cards) {
      if (card.type === 'question') questions.set(card.id, card)
    }
  }
  for (const card of questions.values()) {
    if (card.parentQuestionId !== '' && !questions.has(card.parentQuestionId)) card.parentQuestionId = ''
    if (card.parentQuestionId === card.id) card.parentQuestionId = ''
  }
  for (const card of questions.values()) {
    const seen = new Set([card.id])
    let cursor = questions.get(card.parentQuestionId)
    while (cursor !== undefined) {
      if (seen.has(cursor.id)) {
        card.parentQuestionId = ''
        break
      }
      seen.add(cursor.id)
      cursor = questions.get(cursor.parentQuestionId)
    }
  }
  return {
    version: 1,
    boxLayout: input.boxLayout === 2 ? 2 : 0,
    rootId,
    updatedAt: Math.max(0, finiteOf(input.updatedAt, 0)),
    activeBoardId,
    modelLibrary: sanitizeLibrary(input.modelLibrary),
    tagGroups,
    boards,
  }
}

const HEPTA_COLORS = {
  white: 'white',
  gray: 'gray',
  black: 'gray',
  yellow: 'yellow',
  orange: 'orange',
  red: 'pink',
  pink: 'pink',
  purple: 'purple',
  blue: 'blue',
  green: 'green',
}

const HEPTA_LINE_COLORS = {
  white: '#8a919c',
  gray: '#8a919c',
  black: '#1f2937',
  yellow: '#f59e0b',
  orange: '#f59e0b',
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22a06b',
  purple: '#8b5cf6',
}

/** Standard local locations of Heptabase's database. */
function heptaDatabasePath() {
  const candidates = [
    process.env.INKBOARD_HEPTABASE_DB,
    join(homedir(), 'Library', 'Application Support', 'project-meta', 'hepta.db'),
    process.env.APPDATA === undefined ? undefined : join(process.env.APPDATA, 'project-meta', 'hepta.db'),
    join(homedir(), '.config', 'project-meta', 'hepta.db'),
  ].filter((value) => typeof value === 'string' && value.length > 0)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

/** Open Heptabase's SQLite file read-only; caller closes it. */
function openHeptaDatabase() {
  const file = heptaDatabasePath()
  if (file === null) return null
  return { file, db: new DatabaseSync(file, { readOnly: true }) }
}

/** Extract readable text from a Heptabase ProseMirror document. */
function heptaText(content) {
  if (typeof content !== 'string' || content.trim() === '') return ''
  let parsed
  try {
    parsed = JSON.parse(content)
  } catch {
    return content.trim()
  }
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return ''
    if (node.type === 'text') return typeof node.text === 'string' ? node.text : ''
    if (node.type === 'hardBreak') return '\n'
    if (node.type === 'image') return '[图片]'
    const inner = Array.isArray(node.content) ? node.content.map(walk).join('') : ''
    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'blockquote'
      || node.type === 'codeBlock' || node.type === 'listItem') return `${inner}\n`
    if (node.type === 'bulletList' || node.type === 'orderedList') return inner
    return inner
  }
  return walk(parsed).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Split one Heptabase card into the Inkboard title/body pair. */
function heptaCardText(card) {
  let title = textOf(card.title, 300).trim()
  const lines = heptaText(card.content).split('\n')
  if (title !== '' && lines[0] !== undefined && lines[0].trim() === title) lines.shift()
  if (title === '') {
    const index = lines.findIndex((line) => line.trim() !== '')
    if (index >= 0) {
      title = lines[index].trim()
      lines.splice(index, 1)
    }
  }
  return {
    title: title.slice(0, 300) || '未命名卡片',
    body: lines.join('\n').trim().slice(0, 20_000),
  }
}

function heptaColor(color) {
  return HEPTA_COLORS[color] ?? 'white'
}

function heptaLineColor(color) {
  return HEPTA_LINE_COLORS[color] ?? '#8a919c'
}

function heptaLineWidth(value) {
  const number = finiteOf(value, 2)
  if (number <= 1.5) return 1
  if (number <= 2.5) return 2
  return 3
}

/** Fit one imported board's initial viewport around its cards. */
function heptaView(cards) {
  if (cards.length === 0) return { x: 24, y: 24, zoom: 1 }
  const zoom = 0.8
  const minX = Math.min(...cards.map((card) => card.x))
  const minY = Math.min(...cards.map((card) => card.y))
  return {
    x: bounded(Math.round(24 - minX * zoom), -100_000, 100_000),
    y: bounded(Math.round(24 - minY * zoom), -100_000, 100_000),
    zoom,
  }
}

function newInkId(prefix) {
  return `${prefix}_${randomUUID()}`
}

/** List all non-trashed Heptabase whiteboards. */
function listHeptaBoards(db) {
  const rows = db.prepare(`
    SELECT
      w.id AS id,
      w.name AS name,
      w.last_edited_time AS lastEdited,
      (SELECT COUNT(*) FROM card_instance ci
        JOIN card c ON c.id = ci.card_id
        WHERE ci.whiteboard_id = w.id AND c.is_trashed = 0) AS cardCount,
      (SELECT COUNT(*) FROM whiteboard_instance wi
        WHERE wi.container_type = 'whiteboard' AND wi.container_id = w.id) AS nestedCount
    FROM whiteboard w
    WHERE w.is_trashed = 0
    ORDER BY w.last_edited_time DESC
  `).all()
  return rows.map((row) => ({
    id: String(row.id),
    name: textOf(row.name, 200).trim() || '未命名白板',
    cardCount: Number(row.cardCount) || 0,
    nestedCount: Number(row.nestedCount) || 0,
    lastEdited: textOf(row.lastEdited, 40),
  }))
}

/**
 * Convert selected Heptabase whiteboards (and their nested whiteboards) into
 * an Inkboard document fragment: `boards`, plus box cards for the outer canvas.
 */
function importHeptaBoards(db, rootId, ids) {
  const all = db.prepare('SELECT id, name FROM whiteboard WHERE is_trashed = 0').all()
  const catalog = new Map(all.map((row) => [String(row.id), textOf(row.name, 200).trim() || '未命名白板']))
  const selected = new Set(ids.filter((id) => catalog.has(id)))
  if (selected.size === 0) throw new Error('no valid whiteboards selected')

  const nestedRows = db.prepare(`
    SELECT container_id AS parentId, whiteboard_id AS childId, x, y, color
    FROM whiteboard_instance
    WHERE container_type = 'whiteboard'
  `).all()
  const childrenOf = new Map()
  const firstParentOf = new Map()
  for (const row of nestedRows) {
    const parentId = String(row.parentId)
    const childId = String(row.childId)
    if (!catalog.has(parentId) || !catalog.has(childId) || parentId === childId) continue
    let list = childrenOf.get(parentId)
    if (list === undefined) {
      list = []
      childrenOf.set(parentId, list)
    }
    list.push({
      childId,
      x: bounded(finiteOf(row.x, 40), -100_000, 100_000),
      y: bounded(finiteOf(row.y, 40), -100_000, 100_000),
      color: textOf(row.color, 20) || 'white',
    })
    if (!firstParentOf.has(childId)) firstParentOf.set(childId, parentId)
  }

  const hasSelectedAncestor = (id) => {
    const seen = new Set([id])
    let cursor = firstParentOf.get(id)
    while (cursor !== undefined) {
      if (selected.has(cursor)) return true
      if (seen.has(cursor)) return false
      seen.add(cursor)
      cursor = firstParentOf.get(cursor)
    }
    return false
  }
  const roots = [...selected].filter((id) => !hasSelectedAncestor(id))
  if (roots.length === 0) roots.push([...selected][0])
  const rootSet = new Set(roots)

  const imported = new Map()
  const boardsById = new Map()
  const boards = []
  const rootCards = []
  let rootCardIndex = 0
  let cardTotal = 0
  let edgeTotal = 0

  const importBoard = (heptaId, parentId, instance, isRoot) => {
    if (imported.has(heptaId)) return imported.get(heptaId)
    const title = catalog.get(heptaId) || '未命名白板'
    const board = {
      id: newInkId('b'),
      parentId,
      title,
      cards: [],
      edges: [],
      view: { x: 24, y: 24, zoom: 1 },
    }
    imported.set(heptaId, board)
    boardsById.set(board.id, board)
    boards.push(board)

    if (isRoot) {
      rootCards.push({
        id: newInkId('c'),
        kind: 'board',
        boardId: board.id,
        shape: 'rect',
        title,
        body: '',
        color: 'gray',
        x: 48 + (rootCardIndex % 3) * 430,
        y: 44 + Math.floor(rootCardIndex / 3) * 360,
      })
      rootCardIndex += 1
    } else {
      const parent = boardsById.get(String(parentId))
      if (parent !== undefined) {
        const x = instance === null || instance === undefined
          ? 40 + (parent.cards.filter((card) => card.kind === 'board').length % 4) * 250
          : instance.x
        const y = instance === null || instance === undefined
          ? 40 + Math.floor(parent.cards.filter((card) => card.kind === 'board').length / 4) * 160
          : instance.y
        parent.cards.push({
          id: newInkId('c'),
          kind: 'board',
          boardId: board.id,
          shape: 'rect',
          title,
          body: '',
          color: instance === null || instance === undefined ? 'gray' : heptaColor(instance.color),
          x,
          y,
        })
      }
    }

    const instanceToCard = new Map()
    const cardRows = db.prepare(`
      SELECT ci.id AS instanceId, ci.color AS color, ci.x AS x, ci.y AS y,
             c.title AS title, c.content AS content
      FROM card_instance ci
      JOIN card c ON c.id = ci.card_id
      WHERE ci.whiteboard_id = ? AND c.is_trashed = 0
    `).all(heptaId)
    for (const row of cardRows) {
      const parsed = heptaCardText({ title: row.title, content: row.content })
      if (parsed.title === '未命名卡片' && parsed.body === '') continue
      const cardId = newInkId('c')
      instanceToCard.set(String(row.instanceId), cardId)
      board.cards.push({
        id: cardId,
        kind: 'note',
        boardId: '',
        shape: 'rect',
        title: parsed.title,
        body: parsed.body,
        color: heptaColor(textOf(row.color, 20)),
        x: bounded(finiteOf(row.x, 40), -100_000, 100_000),
        y: bounded(finiteOf(row.y, 40), -100_000, 100_000),
      })
    }
    cardTotal += board.cards.length

    const connectionRows = db.prepare(`
      SELECT begin_id AS beginId, end_id AS endId, color AS color,
             type AS type, line_thickness AS thickness, line_style AS lineStyle
      FROM connection
      WHERE whiteboard_id = ? AND begin_object_type = 'cardInstance' AND end_object_type = 'cardInstance'
    `).all(heptaId)
    for (const row of connectionRows) {
      const from = instanceToCard.get(String(row.beginId))
      const to = instanceToCard.get(String(row.endId))
      if (from === undefined || to === undefined || from === to) continue
      board.edges.push({
        id: newInkId('e'),
        from,
        to,
        color: heptaLineColor(textOf(row.color, 20)),
        width: heptaLineWidth(row.thickness),
        arrow: 'end',
        curve: textOf(row.type, 20) === 'straight' ? 'straight' : 'curved',
        dashed: textOf(row.lineStyle, 20) === 'dashed',
      })
      edgeTotal += 1
    }

    for (const child of childrenOf.get(heptaId) ?? []) {
      if (rootSet.has(child.childId)) continue
      if (imported.has(child.childId)) continue
      importBoard(child.childId, board.id, child, false)
    }
    board.view = heptaView(board.cards)
    return board
  }

  for (const root of roots) importBoard(root, rootId, null, true)
  for (const id of selected) {
    if (!imported.has(id)) importBoard(id, rootId, null, true)
  }
  return {
    rootCards,
    boards,
    stats: { boards: boards.length, cards: cardTotal, edges: edgeTotal },
  }
}

/** Validate the canonical WAV format accepted by speech providers. */
function validateWave(audio, maxDurationSeconds) {
  if (audio.length < 46 || audio.toString('ascii', 0, 4) !== 'RIFF'
    || audio.toString('ascii', 8, 12) !== 'WAVE' || audio.toString('ascii', 12, 16) !== 'fmt '
    || audio.readUInt32LE(16) !== 16 || audio.readUInt16LE(20) !== 1 || audio.readUInt16LE(22) !== 1
    || audio.readUInt32LE(24) !== 16000 || audio.readUInt32LE(28) !== 32000
    || audio.readUInt16LE(32) !== 2 || audio.readUInt16LE(34) !== 16
    || audio.toString('ascii', 36, 40) !== 'data' || audio.readUInt32LE(4) !== audio.length - 8
    || audio.readUInt32LE(40) !== audio.length - 44 || (audio.length - 44) % 2 !== 0) {
    throw new Error('audio must be canonical 16 kHz mono PCM16 WAV')
  }
  const seconds = (audio.length - 44) / 32000
  if (seconds > maxDurationSeconds) throw new Error('recording is too long')
  return seconds
}

/** Keep the model prompt bounded and free of anything not needed for spatial commands. */
function sanitizeBoardSnapshot(input) {
  const board = input !== null && typeof input === 'object' ? input : {}
  const view = board.view !== null && typeof board.view === 'object' ? board.view : {}
  const viewport = board.viewport !== null && typeof board.viewport === 'object' ? board.viewport : {}
  const cards = Array.isArray(board.cards) ? board.cards.slice(0, 120) : []
  return {
    title: textOf(board.title, 80).trim() || '白板',
    view: {
      x: bounded(finiteOf(view.x, 0), -100_000, 100_000),
      y: bounded(finiteOf(view.y, 0), -100_000, 100_000),
      zoom: bounded(finiteOf(view.zoom, 1), 0.25, 2),
    },
    viewport: {
      width: bounded(finiteOf(viewport.width, 900), 100, 5000),
      height: bounded(finiteOf(viewport.height, 700), 100, 5000),
    },
    selectedCardId: typeof board.selectedCardId === 'string' ? board.selectedCardId.slice(0, 80) : null,
    cards: cards.map((card) => {
      const isBox = card?.kind === 'board'
      const isShape = card?.kind === 'shape'
      return {
        id: textOf(card?.id, 80),
        kind: isBox ? 'board' : isShape ? 'shape' : 'note',
        shape: isShape && SHAPES.has(card?.shape) ? card.shape : 'rect',
        title: textOf(card?.title, 100).trim(),
        x: bounded(finiteOf(card?.x, 0), -100_000, 100_000),
        y: bounded(finiteOf(card?.y, 0), -100_000, 100_000),
        w: bounded(finiteOf(card?.w, isBox ? 380 : isShape ? 120 : 210), isShape ? 28 : 100, 2000),
        h: bounded(finiteOf(card?.h, isBox ? 320 : isShape ? 120 : 110), isShape ? 28 : 60, 2000),
      }
    }).filter((card) => card.id !== ''),
  }
}

function decomposePrompt(passage) {
  return [
    '把下面这段文字拆成很少的卡片草稿。只返回一个 JSON 对象，不要 Markdown。',
    '上限：问题 1，概念 5，模型 2，说服力 5。人物只保留正文里出现的名字。',
    '格式：{"question":{"title":"","body":"","questionLevel":"basic|specific"},"cards":[{"type":"concept|model|persuasion|person|thinking","title":"","body":"","facet":"feel|reason", "modelLevel":"experience|method|principle|philosophy"}],"rels":[{"from":"标题","fromType":"question","to":"标题","toType":"concept","rel":"answers"}],"template":"matrix-2|pyramid-3|pyramid-4|triangle|"}',
    '没有把握的字段留空。不要发明正文里没有的人物。',
    '正文：',
    passage,
  ].join('\n')
}

function sanitizeDecomposeDraft(raw, passage) {
  const input = objectOf(raw) ?? {}
  const source = String(passage || '')
  const take = (item, type) => {
    const row = objectOf(item)
    if (row === null) return null
    const title = textOf(row.title, 300).trim()
    if (title === '') return null
    if (type === 'person' && !source.includes(title)) return null
    return {
      type,
      title,
      body: textOf(row.body, 1000),
      questionLevel: type === 'question' ? oneOf(row.questionLevel, QUESTION_LEVELS) : '',
      modelLevel: type === 'model' ? oneOf(row.modelLevel, MODEL_LEVELS) : '',
      facet: type === 'persuasion' ? oneOf(row.facet, FACETS) : '',
    }
  }
  const question = take(input.question, 'question')
  const limits = { concept: 5, model: 2, persuasion: 5, person: 20, thinking: 5 }
  const seen = { concept: 0, model: 0, persuasion: 0, person: 0, thinking: 0 }
  const cards = []
  for (const item of Array.isArray(input.cards) ? input.cards : []) {
    const type = oneOf(objectOf(item)?.type, CARD_TYPES)
    if (!limits[type] || seen[type] >= limits[type]) continue
    const card = take(item, type)
    if (card === null) continue
    seen[type] += 1
    cards.push(card)
  }
  const known = new Set([...(question === null ? [] : [`question:${question.title}`]), ...cards.map((card) => `${card.type}:${card.title}`)])
  const rels = []
  for (const item of Array.isArray(input.rels) ? input.rels.slice(0, 20) : []) {
    const row = objectOf(item)
    if (row === null) continue
    const fromType = oneOf(row.fromType, CARD_TYPES)
    const toType = oneOf(row.toType, CARD_TYPES)
    const from = textOf(row.from, 300).trim()
    const to = textOf(row.to, 300).trim()
    if (!known.has(`${fromType}:${from}`) || !known.has(`${toType}:${to}`)) continue
    rels.push({ from, fromType, to, toType, rel: oneOf(row.rel, RELS) || 'answers' })
  }
  return {
    question,
    cards,
    rels,
    template: FIGURE_TEMPLATES[input.template] === undefined ? '' : input.template,
    slots: [],
  }
}

/** The exact model contract: a small, safe operation set for whiteboard layout. */
function assistantPrompt(snapshot) {
  const cardLines = snapshot.cards.map((card) =>
    `${card.id} | ${card.kind} | ${card.title || '(无标题)'} | x=${card.x} y=${card.y} w=${card.w} h=${card.h}`).join('\n')
  return [
    '你是 Inkboard 白板的空间指令解析器。',
    '用户会用中文口述要如何调整卡片。只返回一个 JSON 对象，不要 Markdown，不要解释。',
    '格式：{"reply":"一句中文确认","operations":[...]}',
    '可用 operation（最多 20 个）：',
    '{"op":"move","cardId":"...","x":数字,"y":数字}',
    '{"op":"moveRelative","cardId":"...","dx":数字,"dy":数字}',
    '{"op":"color","cardId":"...","color":"white|yellow|orange|green|blue|purple|pink|gray"}',
    '{"op":"connect","from":"cardId","to":"cardId"}',
    '{"op":"select","cardId":"..."}',
    '{"op":"open","cardId":"..."}',
    '{"op":"zoom","zoom":0.25到2之间}',
    '不要创建、删除、重命名卡片。不要返回其他 op。',
    '如果指令含糊或找不到卡片，operations 返回空数组，reply 说明需要用户补充什么。',
    '示例：{"reply":"把 A 移到 B 右边","operations":[{"op":"move","cardId":"卡片ID","x":600,"y":100}]}',
    `当前白板：${snapshot.title}`,
    `视口：${snapshot.viewport.width}x${snapshot.viewport.height}，偏移 x=${snapshot.view.x} y=${snapshot.view.y}，zoom=${snapshot.view.zoom}`,
    `当前选中：${snapshot.selectedCardId ?? '无'}`,
    '卡片：',
    cardLines || '(没有卡片)',
    '用户指令：',
  ].join('\n')
}

/** Drop malformed or dangerous model output; only known operations survive. */
function sanitizeAssistantPlan(input, snapshot) {
  const source = input !== null && typeof input === 'object' ? input : {}
  const byId = new Map(snapshot.cards.map((card) => [card.id, card]))
  const colors = new Set(['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'])
  const operations = []
  const rawOperations = Array.isArray(source.operations) ? source.operations.slice(0, 20) : []
  for (const raw of rawOperations) {
    if (operations.length >= 20 || raw === null || typeof raw !== 'object') continue
    const op = textOf(raw.op, 20)
    if (op === 'zoom') {
      const zoom = finiteOf(raw.zoom, NaN)
      if (Number.isFinite(zoom) && zoom >= 0.25 && zoom <= 2) operations.push({ op: 'zoom', zoom })
      continue
    }
    if (op === 'connect') {
      const from = textOf(raw.from, 80)
      const to = textOf(raw.to, 80)
      if (byId.has(from) && byId.has(to) && from !== to) operations.push({ op: 'connect', from, to })
      continue
    }
    const cardId = textOf(raw.cardId, 80)
    const card = byId.get(cardId)
    if (card === undefined) continue
    if (op === 'move') {
      const x = finiteOf(raw.x, NaN)
      const y = finiteOf(raw.y, NaN)
      if (Number.isFinite(x) && Number.isFinite(y)) operations.push({
        op: 'move', cardId, x: bounded(x, -100_000, 100_000), y: bounded(y, -100_000, 100_000),
      })
    } else if (op === 'moveRelative') {
      const dx = finiteOf(raw.dx, 0)
      const dy = finiteOf(raw.dy, 0)
      operations.push({ op: 'moveRelative', cardId,
        dx: bounded(dx, -5000, 5000), dy: bounded(dy, -5000, 5000) })
    } else if (op === 'color') {
      const color = textOf(raw.color, 20)
      if ((card.kind === 'note' || card.kind === 'shape') && colors.has(color)) operations.push({ op: 'color', cardId, color })
      else if (card.kind === 'board' && colors.has(color)) {
        operations.push({ op: 'color', cardId, color: color === 'white' ? 'gray' : color })
      }
    } else if (op === 'select') {
      operations.push({ op: 'select', cardId })
    } else if (op === 'open' && card.kind === 'board') {
      operations.push({ op: 'open', cardId })
    }
  }
  return {
    reply: textOf(source.reply, 300).trim()
      || (operations.length === 0 ? '没有找到可执行的动作，请说清楚要调整哪张卡片。' : '已按你的说法调整。'),
    operations,
  }
}

/** Read a bounded body as bytes, or null when it exceeds the ceiling. */
async function readBytes(req, max) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > max) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

/** Read a bounded JSON body as text, or null when it exceeds the ceiling. */
async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > MAX_BODY_BYTES) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

async function readWereadCover(url) {
  let response
  try {
    response = await fetch(url, {
      redirect: 'manual',
      headers: { accept: 'image/jpeg,image/png,image/webp', referer: 'https://weread.qq.com/' },
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(12_000) : undefined,
    })
  } catch {
    return null
  }
  if (response.status !== 200) return null
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length === 0 || buffer.length > 2_000_000) return null
  const mime = mimeOf(buffer)
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') return null
  return { buffer, mime }
}

async function sendWereadCover(res, url) {
  const cover = await readWereadCover(url)
  if (cover === null) {
    sendJson(res, 502, { ok: false, error: 'cover-fetch' })
    return
  }
  res.statusCode = 200
  res.setHeader('content-type', cover.mime)
  res.setHeader('cache-control', 'private, max-age=86400')
  res.setHeader('content-length', String(cover.buffer.length))
  res.end(cover.buffer)
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

const BOOK_NOTE_W = 220
const BOOK_NOTE_H = 136
const BOOK_ROWS = 7
const BOOK_PAIR = 248
const BOOK_COL = BOOK_PAIR + BOOK_NOTE_W + 48

function rangeStart(value) {
  const start = Number(String(value ?? '').split('-')[0])
  return Number.isFinite(start) ? start : 0
}

function compactText(value) {
  return String(value ?? '').replace(/\s+/g, '')
}

function abstractOf(body) {
  const marker = '\n\n原文：'
  const at = String(body ?? '').lastIndexOf(marker)
  return at === -1 ? '' : String(body).slice(at + marker.length).trim()
}

/** Chapter columns, left to right. A thought sits on the right of the highlight it hangs from. */
function layoutBookNotes(items) {
  const groups = new Map()
  for (const item of items) {
    const key = item.chapter || '未分章'
    if (!groups.has(key)) groups.set(key, { title: key, idx: item.chapterIdx ?? 9999, highlights: [], thoughts: [] })
    const group = groups.get(key)
    if (Number.isFinite(item.chapterIdx)) group.idx = Math.min(group.idx, item.chapterIdx)
    if (item.kindOf === 'thought') group.thoughts.push(item)
    else group.highlights.push(item)
  }
  const ordered = [...groups.values()].sort((a, b) => a.idx - b.idx || a.title.localeCompare(b.title, 'zh'))
  const placed = []
  let col = 0
  let row = 0
  const takeSlot = () => {
    const slot = { col, row }
    row += 1
    if (row >= BOOK_ROWS) { col += 1; row = 0 }
    return slot
  }
  const cell = (item, slot, lane) => ({
    ...item,
    x: Math.round(40 + slot.col * BOOK_COL + lane * BOOK_PAIR),
    y: Math.round(36 + slot.row * (BOOK_NOTE_H + 18)),
    w: BOOK_NOTE_W,
    h: BOOK_NOTE_H,
  })
  for (const group of ordered) {
    if (row !== 0) { col += 1; row = 0 }
    const highlights = [...group.highlights].sort((a, b) => rangeStart(a.range) - rangeStart(b.range) || a.title.localeCompare(b.title, 'zh'))
    const pending = [...group.thoughts]
    const taken = new Set()
    for (const highlight of highlights) {
      const needle = compactText(highlight.body)
      const attached = pending.filter((thought) => {
        if (taken.has(thought)) return false
        const abstract = compactText(thought.abstract)
        return abstract !== '' && (abstract === needle || (abstract.length >= 6 && needle.includes(abstract)))
      })
      const slot = takeSlot()
      placed.push(cell(highlight, slot, 0))
      if (attached.length > 0) {
        taken.add(attached[0])
        placed.push(cell(attached[0], slot, 1))
      }
      for (const extra of attached.slice(1)) {
        taken.add(extra)
        placed.push(cell(extra, takeSlot(), 1))
      }
    }
    for (const thought of pending) {
      if (taken.has(thought)) continue
      placed.push(cell(thought, takeSlot(), 1))
    }
  }
  return placed
}

function questionMarkOf(text) {
  const match = String(text || '').trim().match(/^(?:问题|Q)?\s*(\d+(?:-\d+){0,2})(?:[.、:：\s]|$)/i)
  if (match === null) return null
  const parts = match[1].split('-')
  return { code: parts.join('-'), parent: parts.length > 1 ? parts.slice(0, -1).join('-') : '' }
}

function storedNote(item) {
  const marked = item.kindOf === 'thought' ? questionMarkOf(item.title) : null
  return {
    id: item.id || `note-${randomUUID()}`,
    kind: 'note',
    title: item.title,
    body: item.body,
    color: item.color,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    source: item.source,
    ...(marked === null ? {} : {
      type: 'question',
      questionLevel: marked.parent === '' ? 'basic' : 'specific',
      questionKind: '',
    }),
  }
}

/** Thoughts marked 1 / 1-1 / 1-1-1 become a question tree. Existing parents are kept. */
function linkQuestionMarks(board) {
  const questions = board.cards.filter((card) => card.kind === 'note' && card.type === 'question')
  const byCode = new Map()
  for (const card of questions) {
    const marked = questionMarkOf(card.title)
    if (marked !== null && !byCode.has(marked.code)) byCode.set(marked.code, card)
  }
  let linked = 0
  for (const card of questions) {
    if (card.parentQuestionId) continue
    const marked = questionMarkOf(card.title)
    if (marked === null || marked.parent === '') continue
    const parent = byCode.get(marked.parent)
    if (parent === undefined || parent.id === card.id) continue
    card.parentQuestionId = parent.id
    linked += 1
  }
  return linked
}

/** Draw 挂在 from a thought to the highlight it quotes. Existing lines are kept. */
function linkThoughts(board) {
  const highlights = board.cards
    .filter((card) => card.kind === 'note' && card.color === 'yellow')
    .map((card) => ({ id: card.id, text: compactText(card.body) }))
    .filter((card) => card.text !== '')
  const seen = new Set(board.edges.map((edge) => `${edge.from}>${edge.to}`))
  let linked = 0
  for (const card of board.cards) {
    if (card.kind !== 'note' || card.color !== 'blue') continue
    const needle = compactText(abstractOf(card.body))
    if (needle === '') continue
    const exact = highlights.find((item) => item.text === needle && item.id !== card.id)
    const hit = exact ?? highlights
      .filter((item) => item.id !== card.id && needle.length >= 6 && item.text.includes(needle))
      .sort((a, b) => a.text.length - b.text.length)[0]
    if (hit === undefined || seen.has(`${card.id}>${hit.id}`)) continue
    board.edges.push({
      id: `edge-${randomUUID()}`,
      from: card.id,
      to: hit.id,
      rel: 'answers',
      color: '#8a919c',
      width: 2,
      arrow: 'end',
      curve: 'curved',
      dashed: false,
    })
    seen.add(`${card.id}>${hit.id}`)
    linked += 1
  }
  return linked
}

/** Turn one book's highlights and thoughts into cards, reusing an existing box. */
function pullBookIntoBoard(doc, parent, book, notes, options) {
  const title = String(book.title ?? '').trim() === '' ? '未命名书' : String(book.title).trim().slice(0, 120)
  let board = doc.boards.find((item) => item.parentId === parent.id && item.title === title)
  let created = 0
  let boxCard = null
  if (board === undefined) {
    board = {
      id: `b_${randomUUID()}`,
      parentId: parent.id,
      title,
      cards: [],
      edges: [],
      view: { x: 24, y: 24, zoom: 1 },
      figures: [],
      strokes: [],
    }
    doc.boards.push(board)
    const rightmost = parent.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
    boxCard = {
      id: `box-${randomUUID()}`,
      kind: 'board',
      boardId: board.id,
      title,
      body: '',
      color: 'white',
      x: Math.round(rightmost + 64),
      y: 60,
      w: 380,
      h: 320,
      mentions: [],
      images: [],
    }
    parent.cards.push(boxCard)
    created += 1
  }

  const desired = []
  if (options.highlights) {
    for (const mark of notes.highlights) {
      const text = mark.text
      const cardTitle = text.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? text
      desired.push({
        title: cardTitle.slice(0, 200),
        body: text.slice(0, 20_000),
        color: 'yellow',
        source: { title, loc: mark.chapter },
        chapter: mark.chapter,
        chapterIdx: mark.chapterIdx,
        range: mark.range,
        abstract: '',
        kindOf: 'highlight',
      })
    }
  }
  if (options.popular) {
    for (const mark of notes.popular ?? []) {
      const readers = mark.count > 0 ? `${mark.count} 人划过` : ''
      desired.push({
        title: mark.text.split('\n').map((line) => line.trim()).find((line) => line !== '')?.slice(0, 200) ?? mark.text.slice(0, 200),
        body: readers === '' ? mark.text.slice(0, 20_000) : `${mark.text}\n\n${readers}`.slice(0, 20_000),
        color: 'green',
        source: { title, loc: mark.chapter || '热门划线' },
        chapter: mark.chapter,
        chapterIdx: mark.chapterIdx,
        range: mark.range,
        kindOf: 'popular',
      })
    }
  }
  if (options.reviews) {
    for (const review of notes.reviews ?? []) {
      const stars = review.stars > 0 ? `${'★'.repeat(Math.round(review.stars / 20))}` : ''
      const who = [review.author, stars].filter((part) => part !== '').join(' · ')
      desired.push({
        title: review.text.split('\n').map((line) => line.trim()).find((line) => line !== '')?.slice(0, 200) ?? '书评',
        body: (who === '' ? review.text : `${review.text}\n\n${who}`).slice(0, 20_000),
        color: 'purple',
        source: { title, loc: review.chapter || '书评' },
        chapter: review.chapter || '书评',
        chapterIdx: 9000,
        range: '',
        kindOf: 'review',
      })
    }
  }
  if (options.thoughts) {
    for (const thought of notes.thoughts) {
      const body = thought.abstract === ''
        ? thought.text
        : `${thought.text}\n\n原文：${thought.abstract}`
      desired.push({
        title: (thought.text.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? thought.text).slice(0, 200),
        body: body.slice(0, 20_000),
        color: 'blue',
        source: { title, loc: thought.chapter },
        chapter: thought.chapter,
        chapterIdx: thought.chapterIdx,
        range: thought.range,
        abstract: thought.abstract,
        kindOf: 'thought',
      })
    }
  }

  const notesOnBoard = board.cards.filter((card) => card.kind === 'note')
  const byKey = new Map(notesOnBoard.map((card) => [`${card.title}\u0000${card.body}`, card]))
  const matched = []
  const fresh = []
  for (const item of desired.slice(0, 800)) {
    const found = byKey.get(`${item.title}\u0000${item.body}`)
    if (found !== undefined) matched.push({ ...item, id: found.id })
    else fresh.push(item)
  }
  const matchedIds = new Set(matched.map((item) => item.id))
  const extras = notesOnBoard.filter((card) => !matchedIds.has(card.id))
  /* Only the first pull lays the board out. A later sync must not move cards the user already has. */
  const untouched = notesOnBoard.length === 0
  let arranged = false
  if (untouched) {
    const placed = layoutBookNotes([...matched, ...fresh])
    board.cards = [
      ...board.cards.filter((card) => card.kind !== 'note'),
      ...placed.map((item) => storedNote(item)),
    ]
    board.edges = []
    board.view = { x: 24, y: 24, zoom: 1 }
    arranged = true
  } else if (fresh.length > 0) {
    const right = board.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
    const placed = layoutBookNotes(fresh)
    const origin = placed.reduce((min, card) => Math.min(min, card.x), 40)
    for (const item of placed) {
      board.cards.push(storedNote({ ...item, x: item.x - origin + right + 64 }))
    }
  }
  const linked = linkThoughts(board)
  linkQuestionMarks(board)
  created += fresh.length
  if (boxCard === null) {
    boxCard = parent.cards.find((card) => card.kind === 'board' && card.boardId === board.id) ?? null
  }
  if (boxCard !== null && options.coverImage && (!Array.isArray(boxCard.images) || boxCard.images.length === 0)) {
    boxCard.images = [options.coverImage]
  }

  return { id: board.id, title, created, added: fresh.length, linked, arranged, board, boxCard }
}

const GETNOTE_TYPES = {
  plain_text: '笔记',
  link: '链接',
  img: '图片',
  image: '图片',
  audio: '录音',
  local_audio: '录音',
  class_audio: '课堂',
  meeting: '会议',
  img_text: '图片',
  ref: '得到',
}

/** One knowledge base becomes one box. A later pull only adds notes that are not already there. */
function pullNotesIntoBox(doc, parent, notes, title = '得到大脑') {
  let board = doc.boards.find((item) => item.parentId === parent.id && item.title === title)
  let created = 0
  let boxCard = null
  if (board === undefined) {
    board = {
      id: `b_${randomUUID()}`,
      parentId: parent.id,
      title,
      cards: [],
      edges: [],
      view: { x: 24, y: 24, zoom: 1 },
      figures: [],
      strokes: [],
    }
    doc.boards.push(board)
    const rightmost = parent.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
    boxCard = {
      id: `box-${randomUUID()}`,
      kind: 'board',
      boardId: board.id,
      title,
      body: '',
      color: 'white',
      x: Math.round(rightmost + 64),
      y: 60,
      w: 380,
      h: 320,
      mentions: [],
      images: [],
    }
    parent.cards.push(boxCard)
    created += 1
  }
  const added = addGetnoteNotes(board, notes, title)
  if (boxCard === null) {
    boxCard = parent.cards.find((card) => card.kind === 'board' && card.boardId === board.id) ?? null
  }
  return { id: board.id, title, created, added, board, boxCard }
}

/** Cards are plain text. Keep the summary, drop the markdown marks. */
function plainNote(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
}

/** A same-titled card with a much shorter body is the empty recording from the last sync. Fill it, do not add a second card. */
function addGetnoteNotes(board, notes, sourceTitle) {
  const existing = new Set(board.cards
    .filter((card) => card.kind === 'note')
    .map((card) => `${card.title}\u0000${card.body}`))
  const fresh = []
  let filled = 0
  for (const note of notes.slice(0, 40)) {
    const cardTitle = String(note.title || '未命名笔记').slice(0, 200)
    const body = String(note.body || note.title || '').slice(0, 80_000)
    const prior = board.cards.find((card) => card.kind === 'note' && card.title === cardTitle)
    if (prior !== undefined && prior.body === body) continue
    const audioLoc = ['录音', '会议', '课堂'].includes(String(prior?.source?.loc ?? ''))
      || ['录音', '会议', '课堂'].includes(GETNOTE_TYPES[note.type] || '')
    if (prior !== undefined && audioLoc && body.length > 40 && (prior.body.length < 40 || prior.body.length > body.length + 800)) {
      prior.body = body
      if (prior.source && typeof prior.source === 'object') {
        prior.source = { ...prior.source, loc: GETNOTE_TYPES[note.type] || prior.source.loc || '' }
      }
      filled += 1
      continue
    }
    if (prior !== undefined && prior.body.length + 40 < body.length) {
      prior.body = body
      if (prior.source && typeof prior.source === 'object') {
        prior.source = { ...prior.source, loc: GETNOTE_TYPES[note.type] || prior.source.loc || '' }
      }
      filled += 1
      continue
    }
    if (existing.has(`${cardTitle}\u0000${body}`)) continue
    existing.add(`${cardTitle}\u0000${body}`)
    fresh.push({
      title: cardTitle,
      body,
      color: 'white',
      source: { title: sourceTitle, loc: GETNOTE_TYPES[note.type] || '' },
    })
  }
  for (const item of placeCards(fresh, board)) board.cards.push(storedNote(item))
  return fresh.length + filled
}

/** Drop chosen notes onto a card box that already exists. Does not move what is already there. */
function pullNotesOntoBoard(board, notes, sourceTitle) {
  const added = addGetnoteNotes(board, notes, sourceTitle)
  return { id: board.id, title: board.title, created: 0, added, board, boxCard: null }
}

/** The route carrier and the trust fence that guards it. */
export const inject = ['webServer', 'connection']

/** Register the whiteboard document route. */
export function apply(ctx) {
  const home = resolve(process.env.DSH_HOME?.trim() || join(homedir(), '.dsh'))
  const file = join(home, 'inkboard', 'boards.json')
  const imageDir = join(home, 'inkboard', 'images')
  const connection = ctx.connection
  let writes = Promise.resolve()
  const coverByBook = new Map()

  const rejectionOf = (req) => {
    if (typeof connection?.requestRejection !== 'function') return undefined
    return connection.requestRejection({ headers: req.headers })
  }

  const readDocument = async () => {
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }

  const writeDocument = (doc) => {
    const run = writes.then(async () => {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
      const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
      await writeFile(temporary, JSON.stringify(doc), { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, file)
    })
    writes = run.catch(() => {})
    return run
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method === 'GET') {
        try {
          const doc = await readDocument()
          sendJson(res, 200, doc === null ? null : sanitizeDocument(doc))
        } catch (error) {
          console.error('[inkboard] read failed:', error)
          sendJson(res, 500, { error: 'read-failed' })
        }
        return
      }
      if (req.method === 'PUT') {
        const media = String(req.headers['content-type'] ?? '')
        if (!media.toLowerCase().includes('application/json')) {
          sendJson(res, 415, { error: 'json-required' })
          return
        }
        const body = await readBody(req)
        if (body === null) {
          sendJson(res, 413, { error: 'too-large' })
          return
        }
        let parsed
        try {
          parsed = JSON.parse(body)
        } catch {
          sendJson(res, 400, { error: 'invalid-json' })
          return
        }
        const doc = sanitizeDocument(parsed)
        if (doc === null) {
          sendJson(res, 400, { error: 'invalid-document' })
          return
        }
        try {
          await writeDocument(doc)
          sendJson(res, 200, { ok: true })
        } catch (error) {
          console.error('[inkboard] write failed:', error)
          sendJson(res, 500, { error: 'write-failed' })
        }
        return
      }
      res.statusCode = 405
      res.setHeader('allow', 'GET, PUT')
      res.end()
    },
  }), 'inkboard: document route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: EXPORT_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const media = String(req.headers['content-type'] ?? '')
      if (!media.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { error: 'json-required' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const request = objectOf(input) ?? {}
      const format = request.format === 'zip' ? 'zip' : 'md'
      let doc
      try {
        doc = request.doc === undefined ? await readDocument() : sanitizeDocument(request.doc)
        if (doc !== null && request.doc === undefined) doc = sanitizeDocument(doc)
      } catch (error) {
        console.error('[inkboard] export read failed:', error)
        sendJson(res, 500, { error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { error: 'empty-store' })
        return
      }
      const includeImages = request.images === true
      const rendered = renderMarkdown(doc, includeImages ? {
        imageHref: (card, image, depth) => `${'../'.repeat(depth)}assets/${image.id}.${IMAGE_EXT[image.mime] ?? 'png'}`,
      } : {})
      const stamp = new Date().toISOString().slice(0, 10)
      const name = rendered.rootTitle.replace(/[\\/:*?"<>|]/g, '-').slice(0, 60) || 'inkboard'
      /* Images live beside the document, so they only travel inside a zip. */
      if (format === 'zip' || includeImages) {
        const entries = format === 'zip'
          ? [...rendered.files]
          : [{ path: `${name}.md`, text: rendered.single }]
        if (includeImages) {
          const seen = new Set()
          for (const board of doc.boards) {
            for (const card of board.cards) {
              for (const image of card.images ?? []) {
                if (seen.has(image.id)) continue
                seen.add(image.id)
                const ext = IMAGE_EXT[image.mime]
                if (ext === undefined) continue
                const path = join(imageDir, `${image.id}.${ext}`)
                if (!existsSync(path)) continue
                try {
                  entries.push({ path: `assets/${image.id}.${ext}`, data: await readFile(path) })
                } catch (error) {
                  console.error('[inkboard] export image skipped:', error)
                }
              }
            }
          }
        }
        const buffer = zipFiles(entries)
        res.statusCode = 200
        res.setHeader('content-type', 'application/zip')
        res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${name}-${stamp}.zip`)}`)
        res.setHeader('content-length', String(buffer.length))
        res.end(buffer)
        return
      }
      const markdown = rendered.single
      res.statusCode = 200
      res.setHeader('content-type', 'text/markdown; charset=utf-8')
      res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${name}-${stamp}.md`)}`)
      res.setHeader('content-length', String(Buffer.byteLength(markdown)))
      res.end(markdown)
    },
  }), 'inkboard: markdown export')

  const imagePath = (id, mime) => join(imageDir, `${id}.${IMAGE_EXT[mime]}`)

  const findImage = (id) => {
    if (!IMAGE_ID.test(id)) return null
    for (const [mime, ext] of Object.entries(IMAGE_EXT)) {
      const path = join(imageDir, `${id}.${ext}`)
      if (existsSync(path)) return { path, mime }
    }
    return null
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SOURCES_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method === 'GET') {
        sendJson(res, 200, { sources: await sourceStatus() })
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, POST')
        res.end()
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const request = objectOf(input) ?? {}
      if (request.id === 'github') {
        const token = String(request.token ?? '').trim()
        if (token === '') {
          await setGithub('')
          sendJson(res, 200, { ok: true, sources: await sourceStatus() })
          return
        }
        if (!isGithubToken(token)) {
          sendJson(res, 401, { ok: false, error: 'invalid-github', message: 'Token 以 ghp_ 或 github_pat_ 开头。' })
          return
        }
        try {
          await verifyGithub(token)
          await setGithub(token)
          sendJson(res, 200, { ok: true, sources: await sourceStatus() })
        } catch (error) {
          const code = error instanceof GithubError ? error.code : 'invalid-github'
          sendJson(res, code === 'unauthorized' ? 401 : 502, {
            ok: false,
            error: code,
            message: error instanceof Error ? error.message : 'Token 以 ghp_ 或 github_pat_ 开头。',
          })
        }
        return
      }
      if (request.id === 'getnote') {
        const pasted = parseGetnotePaste(request.paste)
        const clientId = pasted.clientId || String(request.clientId ?? '').trim()
        const key = pasted.key || String(request.key ?? '').trim()
        if (clientId === '' && key === '') {
          await setGetnote('', '')
          sendJson(res, 200, { ok: true, sources: await sourceStatus() })
          return
        }
        if (!isGetnoteClient(clientId) || !isGetnoteKey(key)) {
          sendJson(res, 401, { ok: false, error: 'invalid-getnote', message: '下面要填创建时只出现一次的完整密钥，形如 gk_live_…。详情里的 Key ID 不是密钥。' })
          return
        }
        try {
          await listNotes(clientId, key)
          await setGetnote(clientId, key)
          sendJson(res, 200, { ok: true, sources: await sourceStatus() })
        } catch (error) {
          const code = error instanceof GetnoteError ? error.code : 'invalid-getnote'
          sendJson(res, code === 'unauthorized' || code === 'invalid-getnote' ? 401 : 502, {
            ok: false,
            error: code,
            message: error instanceof GetnoteError
              ? error.message
              : '下面要填创建时只出现一次的完整密钥，形如 gk_live_…。详情里的 Key ID 不是密钥。',
          })
        }
        return
      }
      if (request.id !== 'weread') {
        sendJson(res, 400, { error: 'unknown-source' })
        return
      }
      const key = String(request.key ?? '').trim()
      if (key === '') {
        await setWereadKey('')
        sendJson(res, 200, { ok: true, sources: await sourceStatus() })
        return
      }
      try {
        const verified = await verifyKey(key)
        await setWereadKey(key)
        sendJson(res, 200, { ok: true, books: verified.books, sources: await sourceStatus() })
      } catch (error) {
        const code = error instanceof WereadError ? error.code : 'unknown'
        sendJson(res, code === 'unauthorized' ? 401 : 502, {
          ok: false,
          error: code,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    },
  }), 'inkboard: sources')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: WEREAD_PREFIX,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const pathname = String(req.url || '').split('?')[0]
      const action = pathname.slice(WEREAD_PREFIX.length).replace(/^\/+|\/+$/g, '')
      if (action.startsWith('cover/')) {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        const bookId = decodeURIComponent(action.slice('cover/'.length))
        const url = /^[A-Za-z0-9_-]{1,40}$/.test(bookId) ? coverByBook.get(bookId) : undefined
        if (url === undefined) {
          sendJson(res, 404, { ok: false, error: 'no-cover' })
          return
        }
        await sendWereadCover(res, url)
        return
      }
      if (action === 'books') {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        const key = await getWereadKey()
        if (key === '') {
          sendJson(res, 400, { ok: false, error: 'not-configured', message: '还没有填微信读书 API Key。' })
          return
        }
        try {
          const listed = await listNotebooks(key)
          const pulls = await wereadPulls()
          for (const book of listed.books) {
            if (book.cover !== '') coverByBook.set(book.bookId, book.cover)
          }
          sendJson(res, 200, {
            ok: true,
            total: listed.total,
            books: listed.books.map((book) => ({
              bookId: book.bookId,
              title: book.title,
              author: book.author,
              highlights: book.highlights,
              thoughts: book.thoughts,
              bookmarks: book.bookmarks,
              progress: book.progress,
              sort: book.sort,
              hasCover: book.cover !== '',
              pulledAt: Number(pulls[book.bookId]) || 0,
            })),
          })
        } catch (error) {
          const code = error instanceof WereadError ? error.code : 'unknown'
          sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (action !== 'pull') {
        sendJson(res, 404, { ok: false, error: 'unknown-action' })
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const request = objectOf(input) ?? {}
      const wanted = (Array.isArray(request.books) ? request.books : []).slice(0, 20)
        .map((item) => objectOf(item))
        .filter((item) => item !== null && String(item.id ?? '') !== '')
      if (wanted.length === 0) {
        sendJson(res, 400, { ok: false, error: 'nothing-selected' })
        return
      }
      const key = await getWereadKey()
      if (key === '') {
        sendJson(res, 400, { ok: false, error: 'not-configured' })
        return
      }
      let doc
      try {
        doc = sanitizeDocument(await readDocument())
      } catch (error) {
        console.error('[inkboard] weread read failed:', error)
        sendJson(res, 500, { ok: false, error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { ok: false, error: 'empty-store' })
        return
      }
      const root = doc.boards.find((item) => item.id === doc.rootId)
        ?? doc.boards.find((item) => item.parentId === null)
        ?? doc.boards[0]
      const askedBox = String(request.boxId ?? '').trim()
      const targetBox = askedBox === ''
        ? null
        : (doc.boards.find((item) => item.id === askedBox && item.id !== root.id) ?? null)
      const parent = targetBox ?? root
      const options = {
        highlights: request.highlights !== false,
        thoughts: request.thoughts !== false,
        popular: request.popular === true,
        reviews: request.reviews === true,
      }
      if (!options.highlights && !options.thoughts && !options.popular && !options.reviews) {
        sendJson(res, 400, { ok: false, error: 'nothing-selected' })
        return
      }
      const results = []
      try {
        for (const book of wanted) {
          const notes = await bookNotes(key, String(book.id), options)
          const coverUrl = coverByBook.get(String(book.id))
          let coverImage = null
          if (coverUrl !== undefined) {
            try {
              const cover = await readWereadCover(coverUrl)
              if (cover !== null) {
                const id = `img${randomBytes(8).toString('hex')}`
                const size = imageSize(cover.buffer, cover.mime)
                await mkdir(imageDir, { recursive: true, mode: 0o700 })
                await writeFile(imagePath(id, cover.mime), cover.buffer, { mode: 0o600 })
                coverImage = { id, mime: cover.mime, w: size.w, h: size.h }
              }
            } catch (error) {
              console.error('[inkboard] cover save failed:', error)
            }
          }
          results.push(pullBookIntoBoard(doc, parent, {
            title: String(book.title ?? '未命名书'),
          }, notes, { ...options, coverImage }))
        }
      } catch (error) {
        const code = error instanceof WereadError ? error.code : 'unknown'
        sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        return
      }
      doc.updatedAt = Date.now()
      let clean
      try {
        clean = sanitizeDocument(doc)
        if (clean === null) throw new Error('invalid-document')
        await writeDocument(clean)
        const pulledAt = Date.now()
        for (const book of wanted) await markWereadPull(String(book.id), pulledAt)
      } catch (error) {
        console.error('[inkboard] weread write failed:', error)
        sendJson(res, 500, { ok: false, error: 'write-failed' })
        return
      }
      /* Hand back the saved boards so the page can show them without re-reading
         the store (a pending browser save could still be in flight). */
      const parentSaved = clean.boards.find((item) => item.id === parent.id) ?? null
      const books = results.map((item) => {
        const saved = clean.boards.find((board) => board.id === item.id) ?? null
        const boxCard = parentSaved === null
          ? null
          : (parentSaved.cards.find((card) => card.kind === 'board' && card.boardId === item.id) ?? null)
        return {
          id: item.id,
          title: item.title,
          added: item.added,
          created: item.created,
          linked: item.linked ?? 0,
          arranged: item.arranged === true,
          board: saved,
          boxCard,
        }
      }).filter((item) => item.board !== null)
      sendJson(res, 200, {
        ok: true,
        board: parent.title,
        boardId: parent.id,
        placed: targetBox === null ? 'root' : 'box',
        books,
        created: books.reduce((sum, item) => sum + (item.created ?? 0), 0),
      })
    },
  }), 'inkboard: weread')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: GETNOTE_PREFIX,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const action = String(req.url || '').split('?')[0].slice(GETNOTE_PREFIX.length).replace(/^\/+|\/+$/g, '')
      const saved = await getGetnote()
      if (saved === null) {
        sendJson(res, 400, { ok: false, error: 'not-configured', message: '还没有连接得到大脑。' })
        return
      }
      if (action === 'topics') {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        const page = Math.max(1, Number(new URL(req.url || '/', 'http://inkboard.local').searchParams.get('page')) || 1)
        try {
          const listed = await listTopics(saved.clientId, saved.key, page)
          const pulls = await getnotePulls()
          sendJson(res, 200, {
            ok: true,
            page,
            hasMore: listed.hasMore,
            topics: listed.topics.map((topic) => ({ ...topic, pulledAt: Number(pulls[topic.id]) || 0 })),
          })
        } catch (error) {
          const code = error instanceof GetnoteError ? error.code : 'unknown'
          sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (action === 'topic-notes') {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        const params = new URL(req.url || '/', 'http://inkboard.local').searchParams
        const topic = params.get('topic') ?? ''
        const page = Math.max(1, Number(params.get('page')) || 1)
        if (topic === '') {
          sendJson(res, 400, { ok: false, error: 'nothing-selected' })
          return
        }
        try {
          const listed = await topicNotes(saved.clientId, saved.key, topic, page)
          const pulls = await getnotePulls()
          sendJson(res, 200, {
            ok: true,
            page,
            hasMore: listed.hasMore,
            notes: listed.notes.map((note) => ({
              id: note.id,
              title: note.title,
              type: note.type,
              excerpt: note.excerpt,
              updated: note.updated,
              pulledAt: Number(pulls[`note:${note.id}`]) || 0,
            })),
          })
        } catch (error) {
          const code = error instanceof GetnoteError ? error.code : 'unknown'
          sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (action === 'notes') {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        const cursor = new URL(req.url || '/', 'http://inkboard.local').searchParams.get('cursor') ?? ''
        try {
          const listed = await listNotes(saved.clientId, saved.key, cursor)
          sendJson(res, 200, {
            ok: true,
            cursor: listed.cursor,
            hasMore: listed.hasMore,
            notes: listed.notes.map((note) => ({
              id: note.id,
              title: note.title,
              type: note.type,
              excerpt: note.excerpt,
              updated: note.updated,
            })),
          })
        } catch (error) {
          const code = error instanceof GetnoteError ? error.code : 'unknown'
          sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (action !== 'pull' || req.method !== 'POST') {
        sendJson(res, 404, { ok: false, error: 'unknown-action' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let request
      try {
        request = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const topics = (Array.isArray(request?.topics) ? request.topics : []).slice(0, 8)
        .map((item) => (item !== null && typeof item === 'object' ? item : null))
        .filter((item) => item !== null && String(item.id ?? '') !== '')
      const loose = (Array.isArray(request?.notes) ? request.notes : []).slice(0, 40)
        .map((item) => (item !== null && typeof item === 'object' ? item : null))
        .filter((item) => item !== null && String(item.id ?? '') !== '')
      if (topics.length === 0 && loose.length === 0) {
        sendJson(res, 400, { ok: false, error: 'nothing-selected' })
        return
      }
      let doc
      try {
        doc = sanitizeDocument(await readDocument())
      } catch (error) {
        console.error('[inkboard] getnote read failed:', error)
        sendJson(res, 500, { ok: false, error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { ok: false, error: 'empty-store' })
        return
      }
      const parent = doc.boards.find((item) => item.id === doc.rootId)
        ?? doc.boards.find((item) => item.parentId === null)
        ?? doc.boards[0]
      const askedBox = String(request?.boxId ?? '').trim()
      const targetBox = askedBox === ''
        ? null
        : (doc.boards.find((item) => item.id === askedBox && item.id !== parent.id) ?? null)
      const fillNote = async (item) => {
        let title = String(item.title ?? '未命名笔记')
        let bodyText = String(item.content ?? item.excerpt ?? '')
        let type = String(item.type ?? '')
        if (isAudioNote(type) || bodyText.length < 20) {
          try {
            const detail = await noteDetail(saved.clientId, saved.key, String(item.id))
            if (detail !== null) {
              if (title === '未命名笔记' && detail.title) title = detail.title
              if (detail.type) type = detail.type
              const summary = String(detail.summary ?? '')
              if (summary !== '') bodyText = summary
              else if (detail.content && bodyText.length < 20) bodyText = detail.content
            }
          } catch (error) {
            if (error instanceof GetnoteError && error.code === 'unauthorized') throw error
          }
        }
        return { title, body: plainNote(bodyText || title), type }
      }
      const oneTopic = request?.topic !== null && typeof request.topic === 'object' ? request.topic : null
      const pickedNotes = (Array.isArray(request?.notes) ? request.notes : []).slice(0, 40)
        .map((item) => (item !== null && typeof item === 'object' ? item : null))
        .filter((item) => item !== null && String(item.id ?? '') !== '')
      const results = []
      try {
        if (oneTopic !== null && String(oneTopic.id ?? '') !== '' && pickedNotes.length > 0) {
          const title = String(oneTopic.name ?? '未命名知识库').slice(0, 120) || '未命名知识库'
          const notes = []
          for (const item of pickedNotes) notes.push(await fillNote(item))
          results.push(targetBox === null
            ? pullNotesIntoBox(doc, parent, notes, title)
            : pullNotesOntoBoard(targetBox, notes, title))
        }
        for (const topic of oneTopic !== null && pickedNotes.length > 0 ? [] : topics) {
          const title = String(topic.name ?? '未命名知识库').slice(0, 120) || '未命名知识库'
          const gathered = []
          let page = 1
          let more = true
          while (more && gathered.length < 40 && page <= 3) {
            const listed = await topicNotes(saved.clientId, saved.key, String(topic.id), page)
            for (const note of listed.notes) {
              if (gathered.length >= 40) break
              gathered.push(await fillNote(note))
            }
            more = listed.hasMore === true && listed.notes.length > 0
            page += 1
          }
          results.push(pullNotesIntoBox(doc, parent, gathered, title))
        }
        if (loose.length > 0) {
          const notes = []
          for (const item of loose) notes.push(await fillNote(item))
          results.push(pullNotesIntoBox(doc, parent, notes, '得到大脑'))
        }
      } catch (error) {
        const code = error instanceof GetnoteError ? error.code : 'unknown'
        sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        return
      }
      doc.updatedAt = Date.now()
      let clean
      try {
        clean = sanitizeDocument(doc)
        if (clean === null) throw new Error('invalid-document')
        await writeDocument(clean)
        const pulledAt = Date.now()
        for (const topic of topics) await markGetnotePull(String(topic.id), pulledAt)
        for (const item of pickedNotes) await markGetnotePull(`note:${item.id}`, pulledAt)
      } catch (error) {
        console.error('[inkboard] getnote write failed:', error)
        sendJson(res, 500, { ok: false, error: 'write-failed' })
        return
      }
      const savedParent = clean.boards.find((item) => item.id === parent.id) ?? null
      const books = results.map((result) => {
        const savedBoard = clean.boards.find((item) => item.id === result.id) ?? null
        const boxCard = savedParent === null
          ? null
          : (savedParent.cards.find((card) => card.kind === 'board' && card.boardId === result.id) ?? null)
        return {
          id: result.id,
          title: result.title,
          added: result.added,
          created: result.created,
          linked: 0,
          board: savedBoard,
          boxCard,
        }
      }).filter((item) => item.board !== null)
      sendJson(res, 200, {
        ok: true,
        board: targetBox === null ? parent.title : targetBox.title,
        boardId: targetBox === null ? parent.id : targetBox.id,
        placed: targetBox === null ? 'box' : 'board',
        books,
      })
    },
  }), 'inkboard: getnote')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: GITHUB_PREFIX,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const action = String(req.url || '').split('?')[0].slice(GITHUB_PREFIX.length).replace(/^\/+|\/+$/g, '')
      const token = await getGithub()
      if (token === '') {
        sendJson(res, 400, { ok: false, error: 'not-configured', message: '还没有连接 GitHub。' })
        return
      }
      if (action === 'repos') {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end()
          return
        }
        try {
          const repos = await listRepos(token)
          const pulls = await githubPulls()
          sendJson(res, 200, {
            ok: true,
            repos: repos.map((repo) => ({ ...repo, pulledAt: Number(pulls[repo.fullName]) || 0 })),
          })
        } catch (error) {
          const code = error instanceof GithubError ? error.code : 'unknown'
          sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (action !== 'pull' || req.method !== 'POST') {
        sendJson(res, 404, { ok: false, error: 'unknown-action' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let request
      try {
        request = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const repos = (Array.isArray(request?.repos) ? request.repos : []).slice(0, 4)
        .map((item) => String(item ?? '').trim())
        .filter((item) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(item))
      if (repos.length === 0) {
        sendJson(res, 400, { ok: false, error: 'nothing-selected' })
        return
      }
      let doc
      try {
        doc = sanitizeDocument(await readDocument())
      } catch (error) {
        console.error('[inkboard] github read failed:', error)
        sendJson(res, 500, { ok: false, error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { ok: false, error: 'empty-store' })
        return
      }
      const parent = doc.boards.find((item) => item.id === doc.rootId)
        ?? doc.boards.find((item) => item.parentId === null)
        ?? doc.boards[0]
      const results = []
      try {
        for (const repo of repos) {
          const notes = await repoNotes(token, repo)
          results.push(pullNotesIntoBox(doc, parent, notes, repo))
        }
      } catch (error) {
        const code = error instanceof GithubError ? error.code : 'unknown'
        sendJson(res, 502, { ok: false, error: code, message: error instanceof Error ? error.message : String(error) })
        return
      }
      doc.updatedAt = Date.now()
      let clean
      try {
        clean = sanitizeDocument(doc)
        if (clean === null) throw new Error('invalid-document')
        await writeDocument(clean)
        const pulledAt = Date.now()
        for (const repo of repos) await markGithubPull(repo, pulledAt)
      } catch (error) {
        console.error('[inkboard] github write failed:', error)
        sendJson(res, 500, { ok: false, error: 'write-failed' })
        return
      }
      const savedParent = clean.boards.find((item) => item.id === parent.id) ?? null
      const books = results.map((result) => {
        const savedBoard = clean.boards.find((item) => item.id === result.id) ?? null
        const boxCard = savedParent === null
          ? null
          : (savedParent.cards.find((card) => card.kind === 'board' && card.boardId === result.id) ?? null)
        return {
          id: result.id,
          title: result.title,
          added: result.added,
          created: result.created,
          linked: 0,
          board: savedBoard,
          boxCard,
        }
      }).filter((item) => item.board !== null)
      sendJson(res, 200, { ok: true, board: parent.title, boardId: parent.id, books })
    },
  }), 'inkboard: github')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: INTAKE_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const media = String(req.headers['content-type'] ?? '')
      if (!media.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { error: 'json-required' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const request = objectOf(input) ?? {}
      const parsed = parseIntake(request.text, { source: request.source })
      if (parsed.cards.length === 0) {
        sendJson(res, 200, { ok: true, format: parsed.format, cards: [], created: 0, skipped: 0 })
        return
      }
      /* `apply: false` only parses; the open page inserts the cards itself so a
         later save from the browser cannot drop them. */
      if (request.apply !== true) {
        sendJson(res, 200, { ok: true, format: parsed.format, cards: parsed.cards, created: 0, skipped: 0 })
        return
      }
      let doc
      try {
        doc = sanitizeDocument(await readDocument())
      } catch (error) {
        console.error('[inkboard] intake read failed:', error)
        sendJson(res, 500, { error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { error: 'empty-store' })
        return
      }
      const wanted = textOf(request.board, 80)
      const board = doc.boards.find((item) => item.id === wanted)
        ?? doc.boards.find((item) => item.title === wanted)
        ?? doc.boards.find((item) => item.id === doc.activeBoardId)
        ?? doc.boards[0]
      if (board === undefined) {
        sendJson(res, 404, { error: 'board-not-found' })
        return
      }
      const color = COLORS.has(request.color) ? request.color : 'white'
      const { fresh, skipped } = dedupeCards(parsed.cards, board.cards)
      const placed = placeCards(fresh, board)
      const cards = placed.map((card) => sanitizeCard({
        ...card,
        id: `note-${randomUUID()}`,
        kind: 'note',
        color,
        mentions: [],
        source: { title: parsed.source, loc: '' },
      }, randomUUID())).filter((card) => card !== null)
      if (cards.length > 0) {
        board.cards.push(...cards)
        board.edges = board.edges
        doc.activeBoardId = board.id
        doc.updatedAt = Date.now()
        try {
          await writeDocument(sanitizeDocument(doc))
        } catch (error) {
          console.error('[inkboard] intake write failed:', error)
          sendJson(res, 500, { error: 'write-failed' })
          return
        }
      }
      sendJson(res, 200, {
        ok: true,
        format: parsed.format,
        board: board.title,
        boardId: board.id,
        created: cards.length,
        skipped,
        ids: cards.map((card) => card.id),
      })
    },
  }), 'inkboard: intake')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: OBSIDIAN_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method === 'GET') {
        sendJson(res, 200, { vaults: obsidianVaults() })
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, POST')
        res.end()
        return
      }
      const media = String(req.headers['content-type'] ?? '')
      if (!media.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { error: 'json-required' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { error: 'too-large' })
        return
      }
      let input
      try {
        input = JSON.parse(body)
      } catch {
        sendJson(res, 400, { error: 'invalid-json' })
        return
      }
      const request = objectOf(input) ?? {}
      const vault = obsidianVaults().find((item) => item.path === request.vault) ?? null
      if (vault === null) {
        sendJson(res, 404, { error: 'vault-not-found' })
        return
      }
      let doc
      try {
        doc = request.doc === undefined ? sanitizeDocument(await readDocument()) : sanitizeDocument(request.doc)
      } catch (error) {
        console.error('[inkboard] obsidian read failed:', error)
        sendJson(res, 500, { error: 'read-failed' })
        return
      }
      if (doc === null) {
        sendJson(res, 404, { error: 'empty-store' })
        return
      }
      const folder = safeFolder(request.folder)
      const root = resolve(vault.path, folder)
      if (root !== resolve(vault.path) && !root.startsWith(resolve(vault.path) + sep)) {
        sendJson(res, 400, { error: 'folder-outside-vault' })
        return
      }
      const includeImages = request.images !== false
      const rendered = renderMarkdown(doc, includeImages ? {
        imageHref: (card, image, depth) => `${'../'.repeat(depth)}assets/${image.id}.${IMAGE_EXT[image.mime] ?? 'png'}`,
      } : {})
      const written = []
      try {
        await mkdir(root, { recursive: true })
        for (const file of rendered.files) {
          const target = join(root, file.path)
          await mkdir(dirname(target), { recursive: true })
          await writeFile(target, file.text, { encoding: 'utf8', mode: 0o600 })
          written.push(file.path)
        }
      } catch (error) {
        console.error('[inkboard] obsidian write failed:', error)
        sendJson(res, 500, { error: 'write-failed' })
        return
      }
      let images = 0
      if (includeImages) {
        const seen = new Set()
        for (const board of doc.boards) {
          for (const card of board.cards) {
            for (const image of card.images ?? []) {
              if (seen.has(image.id)) continue
              seen.add(image.id)
              const ext = IMAGE_EXT[image.mime]
              if (ext === undefined) continue
              const source = join(imageDir, `${image.id}.${ext}`)
              if (!existsSync(source)) continue
              try {
                await mkdir(join(root, 'assets'), { recursive: true })
                await writeFile(join(root, 'assets', `${image.id}.${ext}`), await readFile(source))
                images += 1
              } catch (error) {
                console.error('[inkboard] obsidian image skipped:', error)
              }
            }
          }
        }
      }
      sendJson(res, 200, { ok: true, vault: vault.name, folder, path: root, files: written.length, images })
    },
  }), 'inkboard: obsidian vault export')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: IMAGE_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      const buffer = await readBytes(req, MAX_IMAGE_BYTES)
      if (buffer === null || buffer.length === 0) {
        sendJson(res, buffer === null ? 413 : 400, { error: buffer === null ? 'too-large' : 'empty-image' })
        return
      }
      const mime = mimeOf(buffer)
      if (mime === '') {
        sendJson(res, 415, { error: 'unsupported-image' })
        return
      }
      const id = `img${randomBytes(8).toString('hex')}`
      const size = imageSize(buffer, mime)
      try {
        await mkdir(imageDir, { recursive: true, mode: 0o700 })
        await writeFile(imagePath(id, mime), buffer, { mode: 0o600 })
        sendJson(res, 200, { id, mime, w: size.w, h: size.h })
      } catch (error) {
        console.error('[inkboard] image write failed:', error)
        sendJson(res, 500, { error: 'write-failed' })
      }
    },
  }), 'inkboard: image upload')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: IMAGE_PREFIX,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const pathname = String(req.url || '').split('?')[0]
      const id = decodeURIComponent(pathname.slice(IMAGE_PREFIX.length)).replace(/^\/+|\/+$/g, '')
      const found = findImage(id)
      if (req.method === 'DELETE') {
        if (!IMAGE_ID.test(id)) {
          sendJson(res, 400, { error: 'invalid-image' })
          return
        }
        if (found !== null) {
          try { await unlink(found.path) } catch (error) {
            if (error?.code !== 'ENOENT') {
              console.error('[inkboard] image delete failed:', error)
              sendJson(res, 500, { error: 'delete-failed' })
              return
            }
          }
        }
        sendJson(res, 200, { ok: true })
        return
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, HEAD, DELETE')
        res.end()
        return
      }
      if (found === null) {
        res.statusCode = 404
        res.end()
        return
      }
      try {
        const bytes = await readFile(found.path)
        res.statusCode = 200
        res.setHeader('content-type', found.mime)
        res.setHeader('cache-control', 'private, max-age=86400')
        res.setHeader('content-length', String(bytes.length))
        res.end(req.method === 'HEAD' ? undefined : bytes)
      } catch (error) {
        console.error('[inkboard] image read failed:', error)
        res.statusCode = 404
        res.end()
      }
    },
  }), 'inkboard: image file')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: HEPTA_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      let opened = null
      try {
        if (req.method === 'GET') {
          opened = openHeptaDatabase()
          if (opened === null) {
            sendJson(res, 404, { ok: false, error: 'heptabase-not-found' })
            return
          }
          sendJson(res, 200, { ok: true, boards: listHeptaBoards(opened.db) })
          return
        }
        if (req.method === 'POST') {
          const media = String(req.headers['content-type'] ?? '')
          if (!media.toLowerCase().includes('application/json')) {
            sendJson(res, 415, { ok: false, error: 'json-required' })
            return
          }
          const body = await readBody(req)
          if (body === null) {
            sendJson(res, 413, { ok: false, error: 'too-large' })
            return
          }
          let parsed
          try {
            parsed = JSON.parse(body)
          } catch {
            sendJson(res, 400, { ok: false, error: 'invalid-json' })
            return
          }
          const rootId = textOf(parsed?.rootId, 80)
          const ids = Array.isArray(parsed?.ids)
            ? [...new Set(parsed.ids.filter((id) => typeof id === 'string').map((id) => id.slice(0, 80)))].slice(0, 1000)
            : []
          if (rootId === '' || ids.length === 0) {
            sendJson(res, 400, { ok: false, error: 'invalid-selection' })
            return
          }
          opened = openHeptaDatabase()
          if (opened === null) {
            sendJson(res, 404, { ok: false, error: 'heptabase-not-found' })
            return
          }
          const imported = importHeptaBoards(opened.db, rootId, ids)
          sendJson(res, 200, { ok: true, ...imported })
          return
        }
        res.statusCode = 405
        res.setHeader('allow', 'GET, POST')
        res.end()
      } catch (error) {
        console.error('[inkboard] heptabase import failed:', error)
        sendJson(res, 503, { ok: false, error: 'heptabase-unavailable' })
      } finally {
        if (opened !== null) {
          try { opened.db.close() } catch (_) {}
        }
      }
    },
  }), 'inkboard: heptabase import route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SPEECH_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const speech = ctx.get('speechToText')
      if (speech === undefined) {
        sendJson(res, 503, { ok: false, error: 'speech-unavailable' })
        return
      }
      try {
        if (req.method === 'GET') {
          sendJson(res, 200, { ok: true, ...speech.snapshot() })
          return
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('allow', 'GET, POST')
          res.end()
          return
        }
        const media = String(req.headers['content-type'] ?? '')
        if (!media.toLowerCase().includes('application/json')) {
          sendJson(res, 415, { ok: false, error: 'json-required' })
          return
        }
        const body = await readBody(req)
        if (body === null) {
          sendJson(res, 413, { ok: false, error: 'too-large' })
          return
        }
        let parsed
        try {
          parsed = JSON.parse(body)
        } catch {
          sendJson(res, 400, { ok: false, error: 'invalid-json' })
          return
        }
        const action = textOf(parsed?.action, 20)
        if (action === 'prepare') {
          const providerId = textOf(parsed?.providerId, 80)
          if (providerId === '') {
            sendJson(res, 400, { ok: false, error: 'invalid-provider' })
            return
          }
          speech.prepare(providerId)
          sendJson(res, 200, { ok: true, ...speech.snapshot() })
          return
        }
        if (action === 'cancel') {
          const providerId = textOf(parsed?.providerId, 80)
          if (providerId === '') {
            sendJson(res, 400, { ok: false, error: 'invalid-provider' })
            return
          }
          await speech.cancelPreparation(providerId)
          sendJson(res, 200, { ok: true, ...speech.snapshot() })
          return
        }
        if (action === 'transcribe') {
          const encoded = textOf(parsed?.audioBase64, 6 * 1024 * 1024)
          if (encoded === '') {
            sendJson(res, 400, { ok: false, error: 'invalid-audio' })
            return
          }
          const audio = Buffer.from(encoded, 'base64')
          if (audio.toString('base64') !== encoded) {
            sendJson(res, 400, { ok: false, error: 'invalid-audio' })
            return
          }
          if (audio.length > 4 * 1024 * 1024) {
            sendJson(res, 413, { ok: false, error: 'audio-too-large' })
            return
          }
          try {
            validateWave(audio, 120)
          } catch (error) {
            sendJson(res, 400, { ok: false, error: 'invalid-audio', message: error.message })
            return
          }
          const controller = new AbortController()
          const timeout = setTimeout(() => controller.abort(), 120_000)
          let settled = false
          res.on('close', () => { if (!settled) controller.abort() })
          try {
            const spec = speech.resolve({
              audio,
              ...(typeof parsed?.providerId === 'string' && parsed.providerId !== ''
                ? { providerId: parsed.providerId.slice(0, 80) }
                : {}),
              ...(typeof parsed?.language === 'string' && parsed.language !== ''
                ? { language: parsed.language.slice(0, 20) }
                : {}),
            })
            const result = await speech.transcribe(spec, controller.signal)
            settled = true
            sendJson(res, 200, {
              ok: true,
              text: textOf(result?.text, 5000),
              audioSeconds: finiteOf(result?.audioSeconds, 0),
              inferenceSeconds: finiteOf(result?.inferenceSeconds, 0),
            })
          } finally {
            settled = true
            clearTimeout(timeout)
          }
          return
        }
        sendJson(res, 400, { ok: false, error: 'unknown-action' })
      } catch (error) {
        console.error('[inkboard] speech request failed:', error)
        sendJson(res, 500, { ok: false, error: 'speech-failed', message: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'inkboard: speech route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ASSISTANT_ROUTE,
    handler: async (req, res) => {
      const rejection = rejectionOf(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      if (req.method === 'GET') {
        const defaults = ctx.get('agentDefaultModel')
        const selection = defaults?.currentSelection?.()
        sendJson(res, 200, {
          ok: true,
          model: typeof selection?.model === 'string' && selection.model !== '',
        })
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, POST')
        res.end()
        return
      }
      const media = String(req.headers['content-type'] ?? '')
      if (!media.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { ok: false, error: 'json-required' })
        return
      }
      const body = await readBody(req)
      if (body === null) {
        sendJson(res, 413, { ok: false, error: 'too-large' })
        return
      }
      let parsed
      try {
        parsed = JSON.parse(body)
      } catch {
        sendJson(res, 400, { ok: false, error: 'invalid-json' })
        return
      }
      if (parsed?.purpose === 'decompose') {
        const passage = textOf(parsed?.text, 4000).trim()
        if (passage === '') {
          sendJson(res, 400, { ok: false, error: 'empty-command' })
          return
        }
        const llm = ctx.get('llm')
        const defaults = ctx.get('agentDefaultModel')
        const selection = defaults?.currentSelection?.()
        if (llm === undefined || selection === undefined || typeof selection.model !== 'string') {
          sendJson(res, 503, { ok: false, error: 'model-unavailable' })
          return
        }
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 45_000)
        try {
          const chunks = llm.stream({
            provider: selection.provider,
            model: selection.model,
            ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
            system: '你只输出符合要求的 JSON；不执行任何其他任务。',
            messages: [{ role: 'user', content: [{ type: 'text', text: decomposePrompt(passage) }] }],
            temperature: 0,
            maxTokens: 1200,
            signal: controller.signal,
          })
          let output = ''
          for await (const chunk of chunks) {
            if (chunk.type === 'text-delta') output += chunk.text
            else if (chunk.type === 'finish' && chunk.reason.kind === 'error') throw new Error(chunk.reason.failure.message)
          }
          const first = output.indexOf('{')
          const last = output.lastIndexOf('}')
          if (first < 0 || last <= first) throw new Error('model returned no JSON object')
          sendJson(res, 200, { ok: true, draft: sanitizeDecomposeDraft(JSON.parse(output.slice(first, last + 1)), passage) })
        } catch (error) {
          console.error('[inkboard] decompose failed:', error)
          sendJson(res, 502, { ok: false, error: 'model-failed' })
        } finally {
          clearTimeout(timeout)
        }
        return
      }
      const text = textOf(parsed?.text, 1000).trim()
      if (text === '') {
        sendJson(res, 400, { ok: false, error: 'empty-command' })
        return
      }
      const llm = ctx.get('llm')
      const defaults = ctx.get('agentDefaultModel')
      if (llm === undefined || defaults === undefined) {
        sendJson(res, 503, { ok: false, error: 'model-unavailable' })
        return
      }
      const selection = defaults.currentSelection()
      if (selection === undefined || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
        sendJson(res, 503, { ok: false, error: 'model-unavailable' })
        return
      }
      const snapshot = sanitizeBoardSnapshot(parsed?.board)
      const prompt = `${assistantPrompt(snapshot)}${text}`
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 45_000)
      let settled = false
      res.on('close', () => { if (!settled) controller.abort() })
      try {
        const chunks = llm.stream({
          provider: selection.provider,
          model: selection.model,
          ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
          system: '你只输出符合要求的 JSON；不执行任何其他任务。',
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
          temperature: 0,
          maxTokens: 700,
          signal: controller.signal,
        })
        let output = ''
        for await (const chunk of chunks) {
          if (chunk.type === 'text-delta') output += chunk.text
          else if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
            throw new Error(chunk.reason.failure.message)
          }
        }
        const first = output.indexOf('{')
        const last = output.lastIndexOf('}')
        if (first < 0 || last <= first) throw new Error('model returned no JSON object')
        const plan = sanitizeAssistantPlan(JSON.parse(output.slice(first, last + 1)), snapshot)
        settled = true
        sendJson(res, 200, { ok: true, reply: plan.reply, operations: plan.operations, model: selection.model })
      } catch (error) {
        settled = true
        console.error('[inkboard] assistant model failed:', error)
        sendJson(res, 502, {
          ok: false,
          error: 'model-failed',
          message: error instanceof Error ? error.message : String(error),
        })
      } finally {
        settled = true
        clearTimeout(timeout)
      }
    },
  }), 'inkboard: assistant route')
}

const hostTestHooks = globalThis.__inkboardHostTestHooks
if (hostTestHooks !== null && typeof hostTestHooks === 'object') {
  hostTestHooks.sanitizeDocument = sanitizeDocument
  hostTestHooks.sanitizeDecomposeDraft = sanitizeDecomposeDraft
}
