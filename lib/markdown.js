/**
 * Markdown rendering for a stored whiteboard document.
 *
 * Pure functions: no filesystem, no Host APIs. The Host export route, the CLI
 * and the MCP server all render the same way, so one export looks identical
 * whichever door it came through.
 */

const TYPE_LABELS = {
  question: '问题',
  thinking: '思考',
  model: '模型',
  person: '人物',
  concept: '概念',
  persuasion: '说服',
}

const LEVEL_LABELS = { basic: '基础', specific: '具体' }
const MODEL_LEVEL_LABELS = { experience: '经验', method: '方法', principle: '原理', philosophy: '哲学' }
const FACET_LABELS = { feel: '感性', reason: '理性' }
const COLOR_LABELS = {
  white: '白', yellow: '黄', orange: '橙', green: '绿', blue: '蓝', purple: '紫', pink: '粉', gray: '灰',
}
const REL_LABELS = {
  belongs: '属于',
  similar: '相似',
  answers: '挂在',
  placed: '放在',
  proposes: '提出',
  supports: '支持',
  mentions: '提到',
}
const TEMPLATE_LABELS = {
  'matrix-2': '矩阵',
  'pyramid-3': '三层金字塔',
  'pyramid-4': '四层金字塔',
  triangle: '三角模型',
  mindmap: '思维导图',
}
const MINDMAP_SLOTS = ['root', 'b1', 'b2', 'b3', 'b4']

const SKELETON_KEYS = new Set(['id', 'kind', 'boardId', 'shape', 'color', 'x', 'y', 'w', 'h',
  'mentions', 'images', 'type', 'questionLevel', 'parentQuestionId', 'modelLevel', 'facet', 'source'])

function text(value) {
  return typeof value === 'string' ? value : ''
}

function oneLine(value) {
  return text(value).replace(/\s+/g, ' ').trim()
}

/** A card's readable name: its title, else the first non-empty body line. */
export function cardTitle(card) {
  const title = oneLine(card?.title)
  if (title !== '') return title
  const line = text(card?.body).split('\n').map((item) => item.trim()).find((item) => item !== '')
  return line === undefined ? '未命名' : line
}

/** Fold a title into something a filename can hold, keeping CJK readable. */
export function slug(value, fallback = '未命名') {
  const cleaned = oneLine(value)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 60)
  return cleaned === '' ? fallback : cleaned
}

function boardIndex(doc) {
  const map = new Map()
  for (const board of doc.boards) map.set(board.id, board)
  return map
}

function childrenOf(doc, boardId) {
  return doc.boards.filter((board) => board.parentId === boardId)
}

/** Root-first list of board titles, used for headings and file names. */
export function boardPath(doc, board) {
  const byId = boardIndex(doc)
  const path = []
  const seen = new Set()
  let cursor = board
  while (cursor !== undefined && cursor !== null && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    path.unshift(oneLine(cursor.title) || '白板')
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId)
  }
  return path
}

/** Depth-first, root-first board order. */
export function orderedBoards(doc) {
  const roots = doc.boards.filter((board) => board.parentId === null)
  const ordered = []
  const seen = new Set()
  const visit = (board, depth) => {
    if (board === undefined || seen.has(board.id)) return
    seen.add(board.id)
    ordered.push({ board, depth })
    for (const child of childrenOf(doc, board.id)) visit(child, depth + 1)
  }
  for (const root of roots) visit(root, 0)
  for (const board of doc.boards) visit(board, 0)
  return ordered
}

function typeLabel(card) {
  const base = TYPE_LABELS[card.type] ?? ''
  if (base === '') return ''
  if (card.type === 'question' && card.questionLevel !== '') return `${base}（${LEVEL_LABELS[card.questionLevel]}）`
  if (card.type === 'model' && card.modelLevel !== '') return `${base}（${MODEL_LEVEL_LABELS[card.modelLevel]}）`
  if (card.type === 'persuasion' && card.facet !== '') return `${base}（${FACET_LABELS[card.facet]}）`
  return base
}

function cardRank(card) {
  if (card.kind === 'shape') return 8
  if (card.kind === 'board') return 9
  switch (card.type) {
    case 'question': return 0
    case 'thinking': return 1
    case 'model': return 2
    case 'person': return 3
    case 'concept': return 4
    case 'persuasion': return 5
    default: return 6
  }
}

function sortCards(cards) {
  return cards.slice().sort((left, right) => {
    const byRank = cardRank(left) - cardRank(right)
    if (byRank !== 0) return byRank
    if (left.y !== right.y) return left.y - right.y
    return left.x - right.x
  })
}

function metaLine(card) {
  const parts = []
  const type = typeLabel(card)
  if (type !== '') parts.push(type)
  const color = COLOR_LABELS[card.color] ?? ''
  if (color !== '') parts.push(`${color}色`)
  if (card.source && oneLine(card.source.title) !== '') {
    const loc = oneLine(card.source.loc)
    parts.push(`来源：《${oneLine(card.source.title)}》${loc === '' ? '' : ` ${loc}`}`)
  }
  if (card.kind === 'shape') parts.push('图形')
  return parts.join(' · ')
}

function indentBody(body) {
  return text(body)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim()
    /* Keep the author's line breaks: a single newline becomes a Markdown hard break. */
    .replace(/\n(?!\n)/g, '  \n')
}

function figureLines(doc, figure, cardById, itemLevel) {
  const label = TEMPLATE_LABELS[figure.template] ?? figure.template
  const title = oneLine(figure.title)
  const keys = figure.template === 'mindmap' ? MINDMAP_SLOTS : Object.keys(figure.slots || {})
  const parts = []
  for (const key of keys) {
    const slot = figure.slots?.[key]
    if (slot === undefined) continue
    const card = cardById.get(slot.cardId)
    const slotLabel = oneLine(slot.label)
    const name = card === undefined ? '' : cardTitle(card)
    const value = name !== '' ? `「${name}」` : (slotLabel !== '' ? slotLabel : '')
    if (value === '') continue
    const keyName = MINDMAP_SLOTS.includes(key) && figure.template === 'mindmap'
      ? (key === 'root' ? '中心' : `分支${key.slice(1)}`)
      : key.toUpperCase()
    parts.push(`- ${keyName}：${value}`)
  }
  return [`${'#'.repeat(itemLevel)} ${title === '' ? label : `${title}（${label}）`}`, '', ...parts, ''].join('\n')
}

/**
 * Render one board body. `linkTo` decides whether child boards become relative
 * file links (split export) or in-document anchors (single file).
 */
function renderBoardBody(doc, board, options) {
  const { linkTo, headingLevel, counts, backlinks, imageHref, imageDepth = 0 } = options
  const hashes = '#'.repeat(headingLevel)
  const byId = boardIndex(doc)
  const cardById = new Map(board.cards.map((card) => [card.id, card]))
  const anyCardById = new Map(doc.boards.flatMap((item) => item.cards.map((card) => [card.id, card])))
  const childBoards = childrenOf(doc, board.id)
  const lines = []

  const path = boardPath(doc, board)
  lines.push(`${hashes} ${path[path.length - 1]}`)
  lines.push('')

  const notes = board.cards.filter((card) => card.kind === 'note')
  const shapes = board.cards.filter((card) => card.kind === 'shape')
  const boxes = board.cards.filter((card) => card.kind === 'board')
  const questions = notes.filter((card) => card.type === 'question')
  const others = notes.filter((card) => card.type !== 'question')

  const summary = [`${notes.length} 张卡片`]
  if (shapes.length > 0) summary.push(`${shapes.length} 个图形`)
  if (questions.length > 0) summary.push(`${questions.length} 个问题`)
  if (childBoards.length > 0 || boxes.length > 0) summary.push(`${Math.max(childBoards.length, boxes.length)} 个盒子`)
  if (board.edges.length > 0) summary.push(`${board.edges.length} 条关系`)
  if ((board.figures ?? []).length > 0) summary.push(`${board.figures.length} 张模型图`)
  lines.push(`> ${summary.join(' · ')}`)
  lines.push('')

  const itemLevel = Math.min(headingLevel + 2, 6)
  const relOf = (edge) => REL_LABELS[edge.rel] ?? '连着'
  const relationLines = (card) => {
    const items = []
    for (const edge of board.edges) {
      if (edge.from === card.id) {
        const target = cardById.get(edge.to)
        if (target !== undefined) items.push(`- → ${relOf(edge)}：${cardTitle(target)}`)
      } else if (edge.to === card.id) {
        const source = cardById.get(edge.from)
        if (source !== undefined) items.push(`- ← ${relOf(edge)}：${cardTitle(source)}`)
      }
    }
    const mentions = (card.mentions ?? [])
      .map((id) => anyCardById.get(id))
      .filter((item) => item !== undefined)
    if (mentions.length > 0) {
      items.push(`- 引用：${mentions.map((item) => `@${cardTitle(item)}`).join('、')}`)
    }
    for (const back of backlinks.get(card.id) ?? []) {
      const own = back.board === boardPath(doc, board).join('/')
      items.push(`- 被 @：${back.title}${own ? '' : `（${back.board}）`}`)
    }
    return items
  }

  const imageLines = (card) => {
    if (typeof imageHref !== 'function' || !Array.isArray(card.images)) return []
    const out = []
    for (const image of card.images) {
      const href = imageHref(card, image, imageDepth)
      if (typeof href !== 'string' || href === '') continue
      out.push(`![${cardTitle(card)}](${href})`)
    }
    return out
  }

  const cardBlock = (card) => {
    const body = indentBody(card.body)
    const meta = metaLine(card)
    const block = [`${'#'.repeat(itemLevel)} ${cardTitle(card)}`]
    if (body !== '') {
      block.push('')
      block.push(body)
    }
    if (meta !== '') {
      block.push('')
      block.push(`*${meta}*`)
    }
    const relations = relationLines(card)
    if (relations.length > 0) {
      block.push('')
      block.push(...relations)
    }
    const images = imageLines(card)
    if (images.length > 0) {
      block.push('')
      block.push(...images)
    }
    block.push('')
    return block.join('\n')
  }

  if (questions.length > 0) {
    lines.push(`${hashes}# 问题`)
    lines.push('')
    const byIdQuestion = new Map(questions.map((card) => [card.id, card]))
    const roots = questions.filter((card) => card.parentQuestionId === '' || !byIdQuestion.has(card.parentQuestionId))
    const emit = (card, depth) => {
      lines.push(`${'#'.repeat(Math.min(itemLevel + depth, 6))} ${cardTitle(card)}`)
      lines.push('')
      const body = indentBody(card.body)
      if (body !== '') {
        lines.push(body)
        lines.push('')
      }
      const meta = metaLine(card)
      if (meta !== '') {
        lines.push(`*${meta}*`)
        lines.push('')
      }
      const relations = relationLines(card)
      if (relations.length > 0) {
        lines.push(...relations)
        lines.push('')
      }
      const images = imageLines(card)
      if (images.length > 0) {
        lines.push(...images)
        lines.push('')
      }
      for (const child of questions.filter((item) => item.parentQuestionId === card.id)) emit(child, depth + 1)
    }
    for (const root of roots) emit(root, 0)
    lines.push('')
  }

  if (others.length > 0) {
    lines.push(`${hashes}# 卡片`)
    lines.push('')
    for (const card of sortCards(others)) lines.push(cardBlock(card))
  }

  if (shapes.length > 0) {
    lines.push(`${hashes}# 图形`)
    lines.push('')
    for (const card of sortCards(shapes)) {
      const label = oneLine(card.title)
      lines.push(`- ${label === '' ? `未命名${card.shape === 'ellipse' ? '圆形' : card.shape === 'triangle' ? '三角' : card.shape === 'square' ? '方形' : '矩形'}` : label}`)
    }
    lines.push('')
  }

  if (childBoards.length > 0) {
    lines.push(`${hashes}# 盒子`)
    lines.push('')
    for (const child of childBoards) {
      const name = oneLine(child.title) || '白板'
      const size = counts.get(child.id)
      const bits = []
      if (size !== undefined) {
        bits.push(`${size.cards} 张卡片`)
        if (size.shapes > 0) bits.push(`${size.shapes} 个图形`)
        if (size.questions > 0) bits.push(`${size.questions} 个问题`)
        if (size.edges > 0) bits.push(`${size.edges} 条关系`)
        if (size.figures > 0) bits.push(`${size.figures} 张模型图`)
      }
      lines.push(`- [${name}](${linkTo(child)})${bits.length > 0 ? ` — ${bits.join(' · ')}` : ''}`)
      const boxCard = boxes.find((item) => item.boardId === child.id)
      if (boxCard !== undefined) {
        for (const line of relationLines(boxCard)) lines.push(`  ${line}`)
      }
    }
    lines.push('')
  }

  const figures = board.figures ?? []
  if (figures.length > 0) {
    lines.push(`${hashes}# 模型图`)
    lines.push('')
    for (const figure of figures) lines.push(figureLines(doc, figure, cardById, itemLevel))
  }

  return { lines, empty: notes.length === 0 && shapes.length === 0 && childBoards.length === 0 }
}

function exportStamp(now) {
  const date = now instanceof Date ? now : new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Render the whole document.
 *
 * Returns `single` (one Markdown file with every board), `files` (one file per
 * board plus an index, for the split export) and `stats`.
 */
export function renderMarkdown(doc, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date()
  const stamp = exportStamp(now)
  const boards = orderedBoards(doc)
  const byId = boardIndex(doc)
  const totalCards = doc.boards.reduce((sum, board) => sum + board.cards.filter((card) => card.kind !== 'board').length, 0)
  const totalQuestions = doc.boards.reduce((sum, board) => sum + board.cards.filter((card) => card.type === 'question').length, 0)
  const rootTitle = doc.boards.find((board) => board.parentId === null)?.title
    ?? doc.boards[0]?.title
    ?? '智慧白板'
  const space = oneLine(rootTitle) || '智慧白板'

  const counts = new Map()
  for (const board of doc.boards) {
    const notes = board.cards.filter((card) => card.kind === 'note')
    const shapes = board.cards.filter((card) => card.kind === 'shape')
    counts.set(board.id, {
      cards: notes.length,
      shapes: shapes.length,
      questions: notes.filter((card) => card.type === 'question').length,
      edges: board.edges.length,
      figures: (board.figures ?? []).length,
    })
  }
  const backlinks = new Map()
  for (const board of doc.boards) {
    const path = boardPath(doc, board).join('/')
    for (const card of board.cards) {
      for (const id of card.mentions ?? []) {
        if (id === card.id) continue
        const list = backlinks.get(id) ?? []
        if (!list.some((item) => item.title === cardTitle(card) && item.board === path)) {
          list.push({ title: cardTitle(card), board: path })
        }
        backlinks.set(id, list)
      }
    }
  }

  const files = []
  const usedPaths = new Set()
  const fileForBoard = new Map()
  for (const { board, depth } of boards) {
    const parentPath = board.parentId === null ? [] : (fileForBoard.get(board.parentId)?.dir ?? [])
    const name = slug(oneLine(board.title) || '白板')
    let candidate = [...parentPath, name]
    let counter = 2
    while (usedPaths.has(candidate.join('/'))) {
      candidate = [...parentPath, `${name} ${counter}`]
      counter += 1
    }
    usedPaths.add(candidate.join('/'))
    fileForBoard.set(board.id, { dir: candidate, path: `${candidate.join('/')}.md`, depth })
  }

  const singleParts = []
  singleParts.push(`# ${space}`)
  singleParts.push('')
  singleParts.push(`> 导出时间 ${stamp} · ${doc.boards.length} 块白板 · ${totalCards} 张卡片${totalQuestions > 0 ? ` · ${totalQuestions} 个问题` : ''}`)
  singleParts.push('')

  const toc = []
  for (const { board, depth } of boards) {
    const name = oneLine(board.title) || '白板'
    toc.push(`${'  '.repeat(depth)}- [${name}](#${anchorOf(name)})`)
  }
  singleParts.push('## 目录')
  singleParts.push('')
  singleParts.push(...toc)
  singleParts.push('')

  const anchorSeen = new Map()
  const anchorFor = (board) => {
    const name = oneLine(board.title) || '白板'
    const base = anchorOf(name)
    const count = anchorSeen.get(base) ?? 0
    anchorSeen.set(base, count + 1)
    return count === 0 ? base : `${base}-${count}`
  }
  const boardAnchor = new Map()

  for (const { board, depth } of boards) {
    const anchor = anchorFor(board)
    boardAnchor.set(board.id, anchor)
    const { lines } = renderBoardBody(doc, board, {
      headingLevel: 2,
      counts,
      backlinks,
      imageHref: options.imageHref,
      imageDepth: 0,
      linkTo: (child) => `#${boardAnchor.get(child.id) ?? anchorOf(oneLine(child.title) || '白板')}`,
    })
    singleParts.push(...lines)
  }

  const single = `${singleParts.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`

  const indexLines = []
  indexLines.push(`# ${space}`)
  indexLines.push('')
  indexLines.push(`> 导出时间 ${stamp} · ${doc.boards.length} 块白板 · ${totalCards} 张卡片${totalQuestions > 0 ? ` · ${totalQuestions} 个问题` : ''}`)
  indexLines.push('')
  indexLines.push('## 目录')
  indexLines.push('')
  for (const { board, depth } of boards) {
    const entry = fileForBoard.get(board.id)
    const name = oneLine(board.title) || '白板'
    indexLines.push(`${'  '.repeat(depth)}- [${name}](${encodeURI(entry.path)})`)
  }
  indexLines.push('')
  files.push({ path: 'index.md', text: `${indexLines.join('\n')}\n` })

  for (const { board } of boards) {
    const entry = fileForBoard.get(board.id)
    const { lines } = renderBoardBody(doc, board, {
      headingLevel: 1,
      counts,
      backlinks,
      imageHref: options.imageHref,
      imageDepth: entry.path.split('/').length - 1,
      linkTo: (child) => {
        const target = fileForBoard.get(child.id)
        const base = entry.path.split('/').slice(0, -1)
        const relative = relativePath(base, target.path.split('/'))
        return encodeURI(relative)
      },
    })
    files.push({ path: entry.path, text: `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n` })
  }

  return {
    single,
    files,
    stats: { boards: doc.boards.length, cards: totalCards, questions: totalQuestions },
    rootTitle: space,
  }
}

function anchorOf(value) {
  return oneLine(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
}

function relativePath(fromDir, toParts) {
  let shared = 0
  while (shared < fromDir.length && shared < toParts.length - 1 && fromDir[shared] === toParts[shared]) shared += 1
  const up = new Array(fromDir.length - shared).fill('..')
  return [...up, ...toParts.slice(shared)].join('/')
}

export { TEMPLATE_LABELS, REL_LABELS, TYPE_LABELS }
