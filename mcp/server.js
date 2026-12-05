#!/usr/bin/env node
/**
 * Inkboard MCP server (stdio).
 *
 * Lets any MCP-capable agent read the wisdom whiteboard: board tree, cards,
 * questions and relations. Mutating tools exist but stay off unless the server
 * is started with `--write` (or `INKBOARD_MCP_WRITE=1`), because the browser
 * keeps the document in memory and can overwrite an outside edit.
 *
 *   node mcp/server.js [--write]
 *
 * Transport: JSON-RPC 2.0 over newline-delimited stdin/stdout.
 */
import { createInterface } from 'node:readline'

import { dedupeCards, parseIntake, placeCards } from '../lib/intake.js'
import { boardPath, cardTitle, renderMarkdown } from '../lib/markdown.js'
import {
  boardSummary, cardView, resolveBoard, resolveCard, searchCards, subtreeBoards,
} from '../lib/query.js'
import { readSanitized, storeFile, updateDocument } from '../lib/store.js'

const SERVER_INFO = { name: 'inkboard', version: '1.0.0' }
const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

const writeEnabled = process.argv.includes('--write') || process.env.INKBOARD_MCP_WRITE === '1'

/* ------------------------------------------------------------------ shapes */

function boardSummaryView(doc) {
  return boardSummary(doc)
}

/* ------------------------------------------------------------------- tools */

const READ_ONLY_TOOLS = [
  {
    name: 'inkboard_boards',
    description: 'List every whiteboard in the wisdom whiteboard: id, title, path, depth, and counts of cards, questions, connections, model figures and strokes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'inkboard_read_board',
    description: 'Read one whiteboard: its note cards (with type, question level, model level, source), boxes, shapes, connections and model figures. Omit `board` to read the last opened board.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string', description: 'Board id, exact title, or a title path such as 卡片盒/我的白板.' },
        includeBodies: { type: 'boolean', description: 'Include full card bodies instead of a truncated preview. Defaults to false.' },
        maxCards: { type: 'integer', minimum: 1, maximum: 500, description: 'Card cap for this read. Defaults to 200.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_read_card',
    description: 'Read one card by id or exact title: body, type metadata, source, images count, mentions, and its incoming and outgoing connections.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id or exact title.' },
      },
      required: ['card'],
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_search',
    description: 'Search card titles and bodies across every whiteboard. Returns matching cards with their board path and a short snippet.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to find, case-insensitive.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum matches. Defaults to 20.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_export_markdown',
    description: 'Render the whiteboard as Markdown. Without `board`, exports the whole space; with `board`, exports that board and its child boards.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string', description: 'Optional board id, title, or title path. Omit for the whole space.' },
        maxChars: { type: 'integer', minimum: 1000, maximum: 400000, description: 'Truncate the returned Markdown past this length. Defaults to 100000.' },
      },
      additionalProperties: false,
    },
  },
]

const WRITE_TOOLS = [
  {
    name: 'inkboard_import',
    description: 'Bring outside text onto a board as cards: Markdown becomes one card per heading, plain text one per paragraph, and a JSON array of {title, body} becomes one card each. Cards already on the board with the same title and body are skipped.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Markdown, plain text, or a JSON array of {title, body}.' },
        board: { type: 'string', description: 'Board id, title, or title path. Omit for the last opened board.' },
        color: { type: 'string', enum: ['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'], description: 'Card colour. Defaults to white.' },
        source: { type: 'string', description: 'Where the text came from, stored on each card as its source (for example 微信读书).' },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_create_card',
    description: 'Create a note card on a whiteboard. Position defaults to the right of the rightmost card.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string', description: 'Board id, title, or title path. Omit for the last opened board.' },
        title: { type: 'string', description: 'Card title.' },
        body: { type: 'string', description: 'Card body text.' },
        type: { type: 'string', enum: ['', 'question', 'thinking', 'model', 'person', 'concept', 'persuasion'], description: 'Card type. Use question for a question card.' },
        color: { type: 'string', enum: ['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'], description: 'Card colour. Defaults to white.' },
        questionLevel: { type: 'string', enum: ['', 'basic', 'specific'], description: 'Only for question cards.' },
      },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_update_card',
    description: 'Change a card’s title, body, colour, type metadata, or position. Only the fields you pass change.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id or exact title.' },
        title: { type: 'string' },
        body: { type: 'string' },
        color: { type: 'string', enum: ['white', 'yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'gray'] },
        type: { type: 'string', enum: ['', 'question', 'thinking', 'model', 'person', 'concept', 'persuasion'] },
        questionLevel: { type: 'string', enum: ['', 'basic', 'specific'] },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['card'],
      additionalProperties: false,
    },
  },
  {
    name: 'inkboard_link_cards',
    description: 'Connect two cards on the same whiteboard with a named relation. Defaults to a plain connection.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Source card id or exact title.' },
        to: { type: 'string', description: 'Target card id or exact title.' },
        rel: { type: 'string', enum: ['', 'belongs', 'similar', 'answers', 'placed', 'proposes', 'supports', 'mentions'], description: 'Relation name. answers renders as 挂在.' },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
  },
]

function tools() {
  return writeEnabled ? [...READ_ONLY_TOOLS, ...WRITE_TOOLS] : READ_ONLY_TOOLS
}

function textResult(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return { content: [{ type: 'text', text }] }
}

function fail(message) {
  return { content: [{ type: 'text', text: message }], isError: true }
}

async function loadDoc() {
  const doc = await readSanitized()
  if (doc === null) throw new Error(`没有找到白板数据（${storeFile()}）。先在智慧白板里打开一次，或保存一张卡片。`)
  return doc
}

/* ------------------------------------------------------------- tool calls */

async function callTool(name, args) {
  const input = args ?? {}
  switch (name) {
    case 'inkboard_boards': {
      const doc = await loadDoc()
      return textResult({
        store: storeFile(),
        activeBoardId: doc.activeBoardId,
        boards: boardSummaryView(doc),
      })
    }
    case 'inkboard_read_board': {
      const doc = await loadDoc()
      const board = resolveBoard(doc, input.board)
      if (board === null) {
        return fail(`没找到白板「${input.board ?? ''}」。可用白板：${doc.boards.map((item) => item.title).join('、')}`)
      }
      const includeBodies = input.includeBodies === true
      const cap = Math.min(500, Math.max(1, Number(input.maxCards) || 200))
      const cards = board.cards.slice(0, cap).map((card) => cardView(doc, board, card, includeBodies ? 20_000 : 400))
      const titles = new Map(board.cards.map((card) => [card.id, cardTitle(card)]))
      return textResult({
        id: board.id,
        title: board.title,
        path: boardPath(doc, board).join('/'),
        childBoards: doc.boards.filter((item) => item.parentId === board.id).map((item) => ({ id: item.id, title: item.title })),
        cards,
        truncated: board.cards.length > cards.length,
        figures: (board.figures ?? []).map((figure) => ({
          id: figure.id,
          template: figure.template,
          title: figure.title,
          slots: Object.fromEntries(Object.entries(figure.slots ?? {}).map(([key, slot]) => [key, {
            label: slot.label,
            card: slot.cardId === '' ? null : (titles.get(slot.cardId) ?? slot.cardId),
          }])),
        })),
        edges: board.edges.map((edge) => ({
          from: titles.get(edge.from) ?? edge.from,
          to: titles.get(edge.to) ?? edge.to,
          rel: edge.rel || '',
        })),
        strokes: (board.strokes ?? []).length,
      })
    }
    case 'inkboard_read_card': {
      const doc = await loadDoc()
      const found = resolveCard(doc, input.card)
      if (found === null) return fail(`没找到卡片「${input.card ?? ''}」。先用 inkboard_search 找。`)
      const { board, card } = found
      const titles = new Map(board.cards.map((item) => [item.id, cardTitle(item)]))
      return textResult({
        ...cardView(doc, board, card, 20_000),
        outgoing: board.edges.filter((edge) => edge.from === card.id)
          .map((edge) => ({ to: titles.get(edge.to) ?? edge.to, rel: edge.rel || '' })),
        incoming: board.edges.filter((edge) => edge.to === card.id)
          .map((edge) => ({ from: titles.get(edge.from) ?? edge.from, rel: edge.rel || '' })),
        childQuestions: board.cards.filter((item) => item.parentQuestionId === card.id)
          .map((item) => ({ id: item.id, title: cardTitle(item) })),
      })
    }
    case 'inkboard_search': {
      const doc = await loadDoc()
      const hits = searchCards(doc, input.query, Math.min(100, Math.max(1, Number(input.limit) || 20)))
      return textResult({ query: input.query, count: hits.length, hits })
    }
    case 'inkboard_export_markdown': {
      const doc = await loadDoc()
      let markdown
      let scope = '整个白板'
      if (typeof input.board === 'string' && input.board.trim() !== '') {
        const board = resolveBoard(doc, input.board)
        if (board === null) return fail(`没找到白板「${input.board}」。`)
        markdown = renderMarkdown({ ...doc, boards: subtreeBoards(doc, board) }).single
        scope = boardPath(doc, board).join('/')
      } else {
        markdown = renderMarkdown(doc).single
      }
      const max = Math.min(400_000, Math.max(1000, Number(input.maxChars) || 100_000))
      if (markdown.length > max) {
        return textResult(`${markdown.slice(0, max)}\n\n…（已截断，共 ${markdown.length} 字符，可用 board 参数只导出单块白板）`)
      }
      return textResult(markdown)
    }
    case 'inkboard_import': {
      if (!writeEnabled) return fail('写入已关闭。用 node mcp/server.js --write 启动。')
      if (typeof input.text !== 'string' || input.text.trim() === '') return fail('text 不能为空。')
      const parsed = parseIntake(input.text, { source: input.source })
      if (parsed.cards.length === 0) return fail('这段文字里没有可以变成卡片的内容。')
      const doc = await loadDoc()
      const board = resolveBoard(doc, input.board)
      if (board === null) return fail(`没找到白板「${input.board ?? ''}」。`)
      const { fresh, skipped } = dedupeCards(parsed.cards, board.cards)
      const placed = placeCards(fresh, board)
      const color = input.color ?? 'white'
      const cards = placed.map((card) => ({
        id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'note',
        boardId: '',
        shape: 'rect',
        title: card.title,
        body: card.body,
        color,
        x: card.x,
        y: card.y,
        w: card.w,
        h: card.h,
        mentions: [],
        images: [],
        type: '',
        questionLevel: '',
        parentQuestionId: '',
        modelLevel: '',
        facet: '',
        source: { title: parsed.source, loc: '' },
      }))
      if (cards.length > 0) {
        await updateDocument((current) => {
          const target = current.boards.find((item) => item.id === board.id)
          if (target !== undefined) target.cards.push(...cards)
        })
      }
      return textResult({
        ok: true,
        format: parsed.format,
        board: board.title,
        created: cards.length,
        skipped,
        titles: cards.slice(0, 40).map((card) => card.title),
      })
    }
    case 'inkboard_create_card': {
      if (!writeEnabled) return fail('写入已关闭。用 node mcp/server.js --write 启动。')
      if (typeof input.title !== 'string' || input.title.trim() === '') return fail('title 不能为空。')
      const doc = await loadDoc()
      const board = resolveBoard(doc, input.board)
      if (board === null) return fail(`没找到白板「${input.board ?? ''}」。`)
      const rightmost = board.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
      const card = {
        id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'note',
        title: input.title,
        body: typeof input.body === 'string' ? input.body : '',
        color: input.color ?? 'white',
        x: rightmost + 48,
        y: 80,
        w: 210,
        h: 110,
        mentions: [],
        type: input.type ?? '',
        questionLevel: input.questionLevel ?? '',
        parentQuestionId: '',
        modelLevel: '',
        facet: '',
        source: { title: '', loc: '' },
      }
      await updateDocument((current) => {
        const target = current.boards.find((item) => item.id === board.id)
        if (target !== undefined) target.cards.push(card)
      })
      return textResult({ ok: true, id: card.id, board: board.title, title: card.title })
    }
    case 'inkboard_update_card': {
      if (!writeEnabled) return fail('写入已关闭。用 node mcp/server.js --write 启动。')
      const doc = await loadDoc()
      const found = resolveCard(doc, input.card)
      if (found === null) return fail(`没找到卡片「${input.card ?? ''}」。`)
      const patch = {}
      for (const key of ['title', 'body', 'color', 'type', 'questionLevel', 'x', 'y']) {
        if (input[key] !== undefined) patch[key] = input[key]
      }
      if (Object.keys(patch).length === 0) return fail('没有要改的字段。')
      await updateDocument((current) => {
        const board = current.boards.find((item) => item.id === found.board.id)
        const card = board?.cards.find((item) => item.id === found.card.id)
        if (card !== undefined) Object.assign(card, patch)
      })
      return textResult({ ok: true, id: found.card.id, changed: Object.keys(patch) })
    }
    case 'inkboard_link_cards': {
      if (!writeEnabled) return fail('写入已关闭。用 node mcp/server.js --write 启动。')
      const doc = await loadDoc()
      const from = resolveCard(doc, input.from)
      const to = resolveCard(doc, input.to)
      if (from === null) return fail(`没找到起点卡片「${input.from ?? ''}」。`)
      if (to === null) return fail(`没找到终点卡片「${input.to ?? ''}」。`)
      if (from.board.id !== to.board.id) return fail('两张卡片不在同一块白板上。')
      const edge = {
        id: `edge-${Date.now().toString(36)}`,
        from: from.card.id,
        to: to.card.id,
        rel: input.rel ?? '',
        color: '#8a919c',
        width: 2,
        arrow: 'end',
        curve: 'curved',
        dashed: false,
      }
      await updateDocument((current) => {
        const board = current.boards.find((item) => item.id === from.board.id)
        if (board !== undefined) board.edges.push(edge)
      })
      return textResult({ ok: true, from: cardTitle(from.card), to: cardTitle(to.card), rel: edge.rel })
    }
    default:
      return fail(`未知工具：${name}`)
  }
}

/* ---------------------------------------------------------------- protocol */

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result })
}

function replyError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } })
}

async function handle(message) {
  const id = message.id
  const method = message.method
  const isNotification = id === undefined || id === null

  if (method === 'initialize') {
    const requested = message.params?.protocolVersion
    const version = PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0]
    reply(id, {
      protocolVersion: version,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
      instructions: writeEnabled
        ? '智慧白板（Inkboard）读写服务器。先调 inkboard_boards 看白板，再读卡片。写入会直接落到 boards.json。'
        : '智慧白板（Inkboard）只读服务器。先调 inkboard_boards 看白板，再读卡片或用 inkboard_search 找。写入未开启。',
    })
    return
  }
  if (isNotification) return

  if (method === 'ping') {
    reply(id, {})
    return
  }
  if (method === 'tools/list') {
    reply(id, { tools: tools() })
    return
  }
  if (method === 'tools/call') {
    const name = message.params?.name
    try {
      const result = await callTool(name, message.params?.arguments)
      reply(id, result)
    } catch (error) {
      reply(id, fail(error instanceof Error ? error.message : String(error)))
    }
    return
  }
  if (method === 'resources/list') {
    reply(id, { resources: [] })
    return
  }
  if (method === 'prompts/list') {
    reply(id, { prompts: [] })
    return
  }
  if (method === 'logging/setLevel') {
    reply(id, {})
    return
  }
  replyError(id, -32601, `Method not found: ${method}`)
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
/* One request at a time: read-modify-write tool calls must not interleave. */
let queue = Promise.resolve()
input.on('line', (line) => {
  const trimmed = line.trim()
  if (trimmed === '') return
  let message
  try {
    message = JSON.parse(trimmed)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    return
  }
  queue = queue
    .then(() => handle(message))
    .catch((error) => {
      if (message?.id !== undefined) replyError(message.id, -32603, String(error?.message ?? error))
    })
})
