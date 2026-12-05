/**
 * Turning outside text into whiteboard cards.
 *
 * The point is a single intake pipe: WeRead highlights, an Obsidian note, an
 * IMA export, an article, or a JSON list from any tool all become cards through
 * the same rules. Heading structure is kept; everything else is body text.
 */

const MAX_CARDS = 400
const MAX_TITLE = 300
const MAX_BODY = 20_000
const NOTE_W = 210
const NOTE_H = 110

function cleanTitle(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^#+\s*|\s*#+$/g, '')
    .trim()
    .slice(0, MAX_TITLE)
}

function cleanBody(value) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim()
    .slice(0, MAX_BODY)
}

/** A card needs a title; fall back to its first line. */
function makeCard(title, body) {
  const text = cleanBody(body)
  let name = cleanTitle(title)
  let rest = text
  if (name === '') {
    const lines = text.split('\n')
    const first = lines.findIndex((line) => line.trim() !== '')
    if (first === -1) return null
    name = cleanTitle(lines[first]).slice(0, 200) || '未命名'
    rest = lines.slice(first + 1).join('\n').trim()
  }
  return { title: name, body: rest }
}

/** Split Markdown on headings that are not inside a fenced code block. */
function markdownSections(text) {
  const sections = []
  let current = { title: '', lines: [] }
  let fenced = false
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced
    const heading = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading !== null) {
      sections.push(current)
      current = { title: heading[2], lines: [] }
      continue
    }
    current.lines.push(line)
  }
  sections.push(current)
  return sections
}

/**
 * Parse external text into cards.
 *
 * Accepts a JSON array (or `{cards: [...]}`), Markdown, or plain text. Returns
 * `{ format, cards, source }`; `cards` items are `{ title, body }`.
 */
export function parseIntake(raw, options = {}) {
  const text = String(raw ?? '').replace(/\r\n/g, '\n')
  const source = String(options.source ?? '').trim().slice(0, 200)
  const result = { format: 'text', source, cards: [] }
  if (text.trim() === '') return result

  const trimmed = text.trim()
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed)
      const items = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed?.cards) ? parsed.cards : null)
      if (items !== null) {
        result.format = 'json'
        for (const item of items.slice(0, MAX_CARDS)) {
          const card = typeof item === 'string'
            ? makeCard('', item)
            : (item !== null && typeof item === 'object'
              ? makeCard(item.title ?? item.name ?? '', item.body ?? item.text ?? item.content ?? '')
              : null)
          if (card !== null) result.cards.push(card)
        }
        return result
      }
    } catch {
      /* Not JSON after all; fall through to text parsing. */
    }
  }

  let body = text
  let frontTitle = ''
  if (body.startsWith('---\n')) {
    const end = body.indexOf('\n---', 4)
    if (end !== -1) {
      const front = body.slice(4, end)
      const match = /^title:\s*(.+)$/m.exec(front)
      if (match !== null) frontTitle = cleanTitle(match[1].replace(/^["']|["']$/g, ''))
      const after = body.indexOf('\n', end + 4)
      body = after === -1 ? '' : body.slice(after + 1)
      result.format = 'markdown'
    }
  }

  const sections = markdownSections(body).filter((section) => section.title !== '' || section.lines.join('').trim() !== '')
  const hasHeading = sections.some((section) => section.title !== '')

  if (!hasHeading) {
    /* Plain text: a blank line starts a new card. */
    result.format = result.format === 'markdown' ? 'markdown' : 'text'
    /* A titled document is one note; untitled text splits per paragraph. */
    if (frontTitle !== '') {
      const card = makeCard(frontTitle, body)
      if (card !== null) result.cards.push(card)
      return result
    }
    const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter((part) => part !== '')
    for (const paragraph of paragraphs.slice(0, MAX_CARDS)) {
      const card = makeCard('', paragraph)
      if (card !== null) result.cards.push(card)
    }
    return result
  }

  result.format = 'markdown'
  for (const section of sections.slice(0, MAX_CARDS)) {
    const card = makeCard(section.title, section.lines.join('\n'))
    if (card !== null) result.cards.push(card)
  }
  return result
}

/** Drop cards the board already has, so re-importing a source does not double it. */
export function dedupeCards(cards, existing) {
  const seen = new Set(existing.map((card) => `${card.title}\u0000${card.body}`))
  const fresh = []
  let skipped = 0
  for (const card of cards) {
    const key = `${card.title}\u0000${card.body}`
    if (seen.has(key)) {
      skipped += 1
      continue
    }
    seen.add(key)
    fresh.push(card)
  }
  return { fresh, skipped }
}

/** Lay cards out to the right of whatever the board already holds. */
export function placeCards(cards, board, existing = []) {
  const gapX = 32
  const gapY = 28
  const perColumn = 6
  const cardsOnBoard = board === null || board === undefined
    ? existing
    : [...board.cards.map((card) => ({ x: card.x, w: card.w })), ...existing]
  const right = cardsOnBoard.reduce((max, card) => Math.max(max, card.x + card.w), 40)
  const startX = right + 64
  return cards.map((card, index) => {
    const column = Math.floor(index / perColumn)
    const row = index % perColumn
    return {
      ...card,
      x: Math.round(startX + column * (NOTE_W + gapX)),
      y: Math.round(60 + row * (NOTE_H + gapY)),
      w: NOTE_W,
      h: NOTE_H,
    }
  })
}
