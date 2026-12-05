/**
 * Shared access to the stored whiteboard document.
 *
 * The Host plugin, the CLI and the MCP server all read and write the same file
 * (`$DSH_HOME/inkboard/boards.json`). Every write goes through the Host's own
 * `sanitizeDocument`, so an outside writer cannot introduce fields the plugin
 * would drop on its next save.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { sanitizeDocument } from '../index.js'

export function inkboardHome() {
  return resolve(process.env.DSH_HOME?.trim() || join(homedir(), '.dsh'))
}

export function storeFile() {
  return join(inkboardHome(), 'inkboard', 'boards.json')
}

export function storeExists() {
  return existsSync(storeFile())
}

/** Raw stored document, or null when nothing has been saved yet. */
export async function readDocument() {
  try {
    return JSON.parse(await readFile(storeFile(), 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

/** Stored document after Host validation, or null. */
export async function readSanitized() {
  const raw = await readDocument()
  return raw === null ? null : sanitizeDocument(raw)
}

/** Write a document atomically, after Host validation. Throws on invalid input. */
export async function writeDocument(doc) {
  const clean = sanitizeDocument(doc)
  if (clean === null) throw new Error('invalid-document')
  const file = storeFile()
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, JSON.stringify(clean), { encoding: 'utf8', mode: 0o600 })
  await rename(temporary, file)
  return clean
}

/**
 * Read, change, validate and write back.
 *
 * `mutate` receives the sanitized document and returns the same object after
 * editing it (`updatedAt` is bumped here). A read-only caller should use
 * `readSanitized` instead.
 */
export async function updateDocument(mutate) {
  const doc = await readSanitized()
  if (doc === null) throw new Error('empty-store')
  const next = mutate(doc)
  const target = next === undefined ? doc : next
  target.updatedAt = Date.now()
  return writeDocument(target)
}

/** Resolve a board by id, exact title, or a `/`-joined path of titles. */
export function findBoard(doc, query) {
  const text = String(query ?? '').trim()
  if (text === '') return null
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
      const titles = []
      let cursor = board
      const seen = new Set()
      while (cursor !== undefined && cursor !== null && !seen.has(cursor.id)) {
        seen.add(cursor.id)
        titles.unshift(cursor.title)
        cursor = cursor.parentId === null ? undefined : doc.boards.find((item) => item.id === cursor.parentId)
      }
      if (titles.join('/') === path.join('/')) return board
    }
  }
  return null
}

/** Board choices for error messages. */
export function boardChoices(doc, limit = 20) {
  return doc.boards.slice(0, limit).map((board) => ({ id: board.id, title: board.title, parentId: board.parentId }))
}
