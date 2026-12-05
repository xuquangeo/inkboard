#!/usr/bin/env node
/**
 * Inkboard CLI: read (and optionally write) the wisdom whiteboard from a shell.
 *
 *   inkboard boards                      list whiteboards
 *   inkboard board [name]                read one board
 *   inkboard card <id|title>             read one card with its relations
 *   inkboard search <text>               search titles and bodies
 *   inkboard export [--board name] [--out path] [--split]
 *   inkboard create --board name --title "..." [--body "..."] [--type question]
 *   inkboard update <card> [--title ...] [--body ...] [--color yellow]
 *   inkboard link --from A --to B [--rel answers]
 *
 * Add --json anywhere for machine-readable output.
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

import { saveClip } from '../lib/capture.js'
import { dedupeCards, parseIntake, placeCards } from '../lib/intake.js'

import { REL_LABELS, TYPE_LABELS, renderMarkdown } from '../lib/markdown.js'
import { boardSummary, cardView, resolveBoard, resolveCard, searchCards, subtreeBoards } from '../lib/query.js'
import { inkboardHome, readSanitized, storeFile, updateDocument } from '../lib/store.js'
import { zipFiles } from '../lib/zip.js'

const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }

const argv = process.argv.slice(2)
const json = argv.includes('--json')
const rest = argv.filter((item) => item !== '--json')

function flag(name) {
  const index = rest.indexOf(`--${name}`)
  if (index === -1) return undefined
  const value = rest[index + 1]
  return value === undefined || value.startsWith('--') ? '' : value
}

function positional() {
  const out = []
  for (let index = 0; index < rest.length; index += 1) {
    const item = rest[index]
    if (item.startsWith('--')) {
      if (item === '--split' || item === '--help') continue
      if (rest[index + 1] !== undefined && !rest[index + 1].startsWith('--')) index += 1
      continue
    }
    out.push(item)
  }
  return out
}

function print(value) {
  process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`)
}

async function loadDoc() {
  const doc = await readSanitized()
  if (doc === null) {
    throw new Error(`没有找到白板数据（${storeFile()}）。先在智慧白板里打开一次，或保存一张卡片。`)
  }
  return doc
}

function indent(depth) {
  return '  '.repeat(Math.max(0, depth))
}

function relLabel(rel) {
  if (!rel) return '连着'
  return REL_LABELS[rel] ?? rel
}

function cardLine(card) {
  const marks = []
  if (card.type !== '') marks.push(TYPE_LABELS[card.type] ?? card.type)
  if (card.kind === 'board') marks.push('盒子')
  if (card.kind === 'shape') marks.push('图形')
  const body = typeof card.body === 'string' ? card.body.replace(/\s+/g, ' ').trim() : ''
  return `${marks.length > 0 ? `[${marks.join('/')}] ` : ''}${card.title || body.slice(0, 40) || '未命名'}`
}

const HELP = `inkboard — 智慧白板命令行

  inkboard boards                         列出所有白板
  inkboard board [名称]                   读一块白板
  inkboard card <id|标题>                 读一张卡片和它的关系
  inkboard search <关键字>                搜索标题和正文
  inkboard export [--board 名称] [--out 路径] [--split] [--images]
  inkboard import <文件.md|json|txt> [--board 名称] [--color yellow]
  inkboard create --board 名称 --title 标题 [--body 正文] [--type question] [--color yellow]
  inkboard update <id|标题> [--title ...] [--body ...] [--color ...] [--type ...]
  inkboard link --from A --to B [--rel answers]
  inkboard mcp                           打印 MCP 接入配置
  inkboard clip --board 名称 --title 标题 --url 链接 [--text 正文] [--selection 选中]

  全局：--json 输出 JSON

数据文件：${storeFile()}
`

async function main() {
  const command = rest[0]
  const args = positional().slice(1)

  if (command === undefined || command === '--help' || command === 'help') {
    print(HELP)
    return
  }

  if (command === 'mcp') {
    const entry = resolve(dirname(new URL(import.meta.url).pathname), '..', 'mcp', 'server.js')
    print(JSON.stringify({
      mcpServers: {
        inkboard: {
          command: process.execPath,
          args: [entry],
          env: { ELECTRON_RUN_AS_NODE: '1' },
        },
      },
    }, null, 2))
    return
  }

  if (command === 'boards' || command === 'ls') {
    const doc = await loadDoc()
    const boards = boardSummary(doc)
    if (json) {
      print({ store: storeFile(), activeBoardId: doc.activeBoardId, boards })
      return
    }
    print(`数据：${storeFile()}`)
    for (const board of boards) {
      print(`${indent(board.depth)}${board.title}  (${board.id})`)
      print(`${indent(board.depth)}  ${board.cards} 卡片 · ${board.questions} 问题 · ${board.boxes} 盒子 · ${board.edges} 关系 · ${board.figures} 模型图`)
    }
    return
  }

  if (command === 'board' || command === 'read') {
    const doc = await loadDoc()
    const board = resolveBoard(doc, args[0])
    if (board === null) throw new Error(`没找到白板「${args[0] ?? ''}」。先用 inkboard boards 看列表。`)
    if (json) {
      print({
        id: board.id,
        title: board.title,
        cards: board.cards.map((card) => cardView(doc, board, card, 0)),
        edges: board.edges,
        figures: board.figures,
      })
      return
    }
    print(`# ${board.title}`)
    print(`${board.cards.length} 张卡片 · ${board.edges.length} 条关系 · ${(board.figures ?? []).length} 张模型图`)
    print('')
    const titles = new Map(board.cards.map((card) => [card.id, card.title || '未命名']))
    for (const card of board.cards) {
      print(`- ${cardLine(card)}  (${card.id})`)
      const body = typeof card.body === 'string' ? card.body.trim() : ''
      if (body !== '' && body !== card.title) {
        for (const line of body.split('\n').slice(0, 12)) print(`    ${line}`)
      }
      const meta = []
      if (card.type === 'question' && card.questionLevel !== '') meta.push(card.questionLevel === 'basic' ? '基础问题' : '具体问题')
      if (card.type === 'model' && card.modelLevel !== '') meta.push(`模型/${card.modelLevel}`)
      if (card.source && card.source.title) meta.push(`来源《${card.source.title}》${card.source.loc || ''}`)
      if (meta.length > 0) print(`    · ${meta.join(' · ')}`)
      for (const edge of board.edges) {
        if (edge.from !== card.id) continue
        print(`    → ${relLabel(edge.rel)} ${titles.get(edge.to) ?? edge.to}`)
      }
    }
    return
  }

  if (command === 'card') {
    const doc = await loadDoc()
    const found = resolveCard(doc, args[0])
    if (found === null) throw new Error(`没找到卡片「${args[0] ?? ''}」。先用 inkboard search 找。`)
    const { board, card } = found
    const view = cardView(doc, board, card, 0)
    const titles = new Map(board.cards.map((item) => [item.id, item.title || '未命名']))
    const relations = {
      outgoing: board.edges.filter((edge) => edge.from === card.id).map((edge) => ({ to: titles.get(edge.to) ?? edge.to, rel: relLabel(edge.rel) })),
      incoming: board.edges.filter((edge) => edge.to === card.id).map((edge) => ({ from: titles.get(edge.from) ?? edge.from, rel: relLabel(edge.rel) })),
      children: board.cards.filter((item) => item.parentQuestionId === card.id).map((item) => item.title),
    }
    if (json) {
      print({ ...view, board: board.title, ...relations })
      return
    }
    print(`# ${view.title}`)
    print(`${board.title} · ${view.id}`)
    if (view.body) {
      print('')
      print(view.body)
    }
    print('')
    const meta = []
    if (view.type) meta.push(view.type)
    if (view.questionLevel) meta.push(view.questionLevel)
    if (view.modelLevel) meta.push(view.modelLevel)
    if (view.color) meta.push(`颜色 ${view.color}`)
    if (view.source?.title) meta.push(`来源《${view.source.title}》${view.source.loc || ''}`)
    if (meta.length > 0) print(`· ${meta.join(' · ')}`)
    for (const item of relations.outgoing) print(`→ ${item.rel} ${item.to}`)
    for (const item of relations.incoming) print(`← ${item.rel} ${item.from}`)
    for (const child of relations.children) print(`↳ 子问题 ${child}`)
    return
  }

  if (command === 'search') {
    const doc = await loadDoc()
    const query = args.join(' ').trim()
    if (query === '') throw new Error('给一个搜索词。')
    const limit = Number(flag('limit')) || 20
    const hits = searchCards(doc, query, Math.min(100, limit))
    if (json) {
      print({ query, count: hits.length, hits })
      return
    }
    if (hits.length === 0) {
      print(`没有找到「${query}」。`)
      return
    }
    for (const hit of hits) print(`[${hit.boardPath}] ${hit.title}  (${hit.id})\n    ${hit.snippet}`)
    return
  }

  if (command === 'export') {
    const doc = await loadDoc()
    const boardQuery = flag('board')
    const out = flag('out')
    const split = rest.includes('--split')
    const scope = boardQuery === undefined || boardQuery === '' ? doc : (() => {
      const board = resolveBoard(doc, boardQuery)
      if (board === null) throw new Error(`没找到白板「${boardQuery}」。`)
      return { ...doc, boards: subtreeBoards(doc, board) }
    })()
    const withImages = rest.includes('--images')
    const imageHref = withImages
      ? (card, image, depth) => `${'../'.repeat(depth)}assets/${image.id}.${IMAGE_EXT[image.mime] ?? 'png'}`
      : undefined
    const rendered = renderMarkdown(scope, imageHref === undefined ? {} : { imageHref })
    const copyImages = async (dir) => {
      if (!withImages) return 0
      const source = join(inkboardHome(), 'inkboard', 'images')
      const done = new Set()
      for (const board of scope.boards) {
        for (const card of board.cards) {
          for (const image of card.images ?? []) {
            if (done.has(image.id)) continue
            done.add(image.id)
            const ext = IMAGE_EXT[image.mime]
            if (ext === undefined) continue
            const from = join(source, `${image.id}.${ext}`)
            if (!existsSync(from)) continue
            const to = join(dir, 'assets', `${image.id}.${ext}`)
            await mkdir(join(dir, 'assets'), { recursive: true })
            await copyFile(from, to)
          }
        }
      }
      return done.size
    }
    if (out === undefined || out === '') {
      if (split || withImages) {
        if (withImages) throw new Error('图片只能写到目录：加 --out。')
        process.stdout.write(zipFiles(rendered.files))
        return
      }
      print(rendered.single)
      return
    }
    const target = resolve(out)
    if (split) {
      await mkdir(target, { recursive: true })
      for (const file of rendered.files) {
        const path = join(target, file.path)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, file.text, 'utf8')
      }
      const images = await copyImages(target)
      print(`已导出 ${rendered.files.length} 个 Markdown 文件到 ${target}${images > 0 ? `，图片 ${images} 张` : ''}`)
      return
    }
    const file = target.endsWith('.md') || target.endsWith('.markdown') ? target : join(target, `${basename(rendered.rootTitle)}.md`)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, rendered.single, 'utf8')
    const images = await copyImages(dirname(file))
    print(`已导出 Markdown 到 ${file}（${rendered.single.length} 字符）${images > 0 ? `，图片 ${images} 张` : ''}`)
    return
  }

  if (command === 'clip') {
    const saved = await saveClip({
      board: flag('board'),
      page: {
        url: flag('url') ?? '',
        title: flag('title') ?? '',
        text: flag('text') ?? '',
        selection: flag('selection') ?? '',
      },
    })
    print(json ? saved : `已存入 ${saved.boardPath}：${saved.created} 张${saved.skipped > 0 ? `，跳过 ${saved.skipped} 张重复` : ''}`)
    if (saved.created > 0) print('提示：浏览器里打开着的白板请刷新，否则下一次保存会覆盖这次写入。')
    return
  }

  if (command === 'import') {
    const file = args[0]
    if (file === undefined || file === '') throw new Error('给一个文件路径。')
    const text = await readFile(resolve(file), 'utf8')
    const parsed = parseIntake(text, { source: basename(file) })
    if (parsed.cards.length === 0) {
      print('这个文件里没有可以变成卡片的内容。')
      return
    }
    const doc = await loadDoc()
    const board = resolveBoard(doc, flag('board'))
    if (board === null) throw new Error(`没找到白板「${flag('board') ?? ''}」。`)
    const color = flag('color') ?? 'white'
    const { fresh, skipped } = dedupeCards(parsed.cards, board.cards)
    const placed = placeCards(fresh, board)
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
    print(json
      ? { ok: true, format: parsed.format, created: cards.length, skipped, board: board.title }
      : `导入 ${cards.length} 张卡片到 ${board.title}${skipped > 0 ? `，跳过 ${skipped} 张重复` : ''}`)
    if (cards.length > 0) print('提示：浏览器里打开着的白板请刷新，否则下一次保存会覆盖这次写入。')
    return
  }

  if (command === 'create') {
    const doc = await loadDoc()
    const board = resolveBoard(doc, flag('board'))
    if (board === null) throw new Error(`没找到白板「${flag('board') ?? ''}」。`)
    const title = flag('title')
    if (title === undefined || title === '') throw new Error('给一个 --title。')
    const rightmost = board.cards.reduce((max, card) => Math.max(max, card.x + card.w), 40)
    const card = {
      id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'note',
      title,
      body: flag('body') ?? '',
      color: flag('color') ?? 'white',
      x: rightmost + 48,
      y: 80,
      w: 210,
      h: 110,
      mentions: [],
      type: flag('type') ?? '',
      questionLevel: '',
      parentQuestionId: '',
      modelLevel: '',
      facet: '',
      source: { title: '', loc: '' },
    }
    await updateDocument((current) => {
      const target = current.boards.find((item) => item.id === board.id)
      if (target !== undefined) target.cards.push(card)
    })
    print(json ? { ok: true, id: card.id } : `已创建 ${card.id}「${title}」在 ${board.title}`)
    print('提示：浏览器里打开着的白板请刷新，否则下一次保存会覆盖这次写入。')
    return
  }

  if (command === 'update') {
    const doc = await loadDoc()
    const found = resolveCard(doc, args[0])
    if (found === null) throw new Error(`没找到卡片「${args[0] ?? ''}」。`)
    const patch = {}
    for (const key of ['title', 'body', 'color', 'type', 'questionLevel']) {
      const value = flag(key)
      if (value !== undefined) patch[key] = value
    }
    if (Object.keys(patch).length === 0) throw new Error('没有要改的字段。')
    await updateDocument((current) => {
      const board = current.boards.find((item) => item.id === found.board.id)
      const card = board?.cards.find((item) => item.id === found.card.id)
      if (card !== undefined) Object.assign(card, patch)
    })
    print(json ? { ok: true, changed: Object.keys(patch) } : `已更新 ${found.card.id}：${Object.keys(patch).join('、')}`)
    print('提示：浏览器里打开着的白板请刷新，否则下一次保存会覆盖这次写入。')
    return
  }

  if (command === 'link') {
    const doc = await loadDoc()
    const from = resolveCard(doc, flag('from'))
    const to = resolveCard(doc, flag('to'))
    if (from === null) throw new Error(`没找到起点卡片「${flag('from') ?? ''}」。`)
    if (to === null) throw new Error(`没找到终点卡片「${flag('to') ?? ''}」。`)
    if (from.board.id !== to.board.id) throw new Error('两张卡片不在同一块白板上。')
    const edge = {
      id: `edge-${Date.now().toString(36)}`,
      from: from.card.id,
      to: to.card.id,
      rel: flag('rel') ?? '',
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
    print(json ? { ok: true } : `已连线：${from.card.title || from.card.id} → ${to.card.title || to.card.id}${edge.rel ? `（${edge.rel}）` : ''}`)
    print('提示：浏览器里打开着的白板请刷新，否则下一次保存会覆盖这次写入。')
    return
  }

  throw new Error(`未知命令：${command}。用 inkboard --help 看用法。`)
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
