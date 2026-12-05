/**
 * Read-side helpers shared by the CLI and the MCP server.
 *
 * Everything here takes an already-sanitized document and returns plain JSON or
 * strings; nothing writes.
 */
import { cardTitle, boardPath, orderedBoards } from './markdown.js'

export { cardTitle, boardPath, orderedBoards }

export function allCards(doc) {
  return doc.boards.flatMap((board) => board.cards.map((card) => ({ board, card })))
}

export function boardSummary(doc) {
  const order = new Map(orderedBoards(doc).map(({ board, depth }) => [board.id, depth]))
  return doc.boards.map((board) => ({
    id: board.id,
    title: board.title,
    parentId: board.parentId,
    path: boardPath(doc, board).join('/'),
    depth: order.get(board.id) ?? 0,
    cards: board.cards.filter((card) => card.kind !== 'board').length,
    boxes: board.cards.filter((card) => card.kind === 'board').length,
    questions: board.cards.filter((card) => card.type === 'question').length,
    edges: board.edges.length,
    figures: (board.figures ?? []).length,
    strokes: (board.strokes ?? []).length,
  }))
}

export function cardView(doc, board, card, bodyLimit = 400) {
  const body = typeof card.body === 'string' ? card.body : ''
  return {
    id: card.id,
    kind: card.kind,
    boardId: board.id,
    boardPath: boardPath(doc, board).join('/'),
    type: card.type || '',
    title: cardTitle(card),
    color: card.color,
    x: Math.round(card.x),
    y: Math.round(card.y),
    w: Math.round(card.w),
    h: Math.round(card.h),
    questionLevel: card.questionLevel || '',
    parentQuestionId: card.parentQuestionId || '',
    modelLevel: card.modelLevel || '',
    facet: card.facet || '',
    source: card.source ?? { title: '', loc: '' },
    mentions: card.mentions ?? [],
    ...(bodyLimit > 0 && body !== '' ? { body: body.length > bodyLimit ? `${body.slice(0, bodyLimit)}…` : body } : {}),
    ...(card.kind === 'board' ? { childBoardId: card.boardId } : {}),
    ...(card.kind === 'shape' ? { shape: card.shape } : {}),
    ...(card.images !== undefined && card.images.length > 0 ? { images: card.images.length } : {}),
  }
}

export function resolveBoard(doc, query) {
  const text = String(query ?? '').trim()
  if (text === '') return doc.boards.find((board) => board.id === doc.activeBoardId) ?? null
  const byId = doc.boards.find((board) => board.id === text)
  if (byId !== undefined) return byId
  const exact = doc.boards.filter((board) => board.title === text)
  if (exact.length === 1) return exact[0]
  const folded = text.toLowerCase()
  const loose = doc.boards.filter((board) => board.title.toLowerCase().includes(folded))
  if (loose.length === 1) return loose[0]
  const path = text.split('/').map((part) => part.trim()).filter((part) => part !== '')
  if (path.length > 1) {
    for (const board of doc.boards) {
      if (boardPath(doc, board).join('/') === path.join('/')) return board
    }
  }
  return null
}

/** A board plus every box nested under it, in document order. */
export function subtreeBoards(doc, board) {
  const keep = new Set([board.id])
  let grew = true
  while (grew) {
    grew = false
    for (const item of doc.boards) {
      if (keep.has(item.id) || item.parentId === null) continue
      if (keep.has(item.parentId)) {
        keep.add(item.id)
        grew = true
      }
    }
  }
  return doc.boards.filter((item) => keep.has(item.id))
}

export function resolveCard(doc, query) {
  const text = String(query ?? '').trim()
  if (text === '') return null
  const byId = allCards(doc).filter(({ card }) => card.id === text)
  if (byId.length === 1) return byId[0]
  const exact = allCards(doc).filter(({ card }) => cardTitle(card) === text)
  if (exact.length === 1) return exact[0]
  const folded = text.toLowerCase()
  const loose = allCards(doc).filter(({ card }) => cardTitle(card).toLowerCase().includes(folded))
  return loose.length === 1 ? loose[0] : null
}

export function searchCards(doc, query, limit = 20) {
  const needle = String(query ?? '').trim().toLowerCase()
  if (needle === '') return []
  const hits = []
  for (const { board, card } of allCards(doc)) {
    const flat = `${card.title}\n${card.body}`.replace(/\s+/g, ' ')
    const at = flat.toLowerCase().indexOf(needle)
    if (at === -1) continue
    hits.push({
      ...cardView(doc, board, card, 0),
      snippet: `…${flat.slice(Math.max(0, at - 40), at + 120)}…`,
    })
    if (hits.length >= limit) break
  }
  return hits
}
