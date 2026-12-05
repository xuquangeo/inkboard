/**
 * Local storage for source credentials.
 *
 * Keys never travel back to the browser: the UI only sees a masked hint. The
 * file sits beside the board document with mode 0600.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { inkboardHome } from './store.js'

const WEREAD_KEY = /^wrk-[A-Za-z0-9_-]{8,80}$/
const GETNOTE_KEY = /^gk_(?:live_)?[A-Za-z0-9_.-]{8,200}$/
const GETNOTE_CLIENT = /^cli_[A-Za-z0-9_-]{4,80}$/
const GITHUB_TOKEN = /^(?:ghp_[A-Za-z0-9]{20,80}|github_pat_[A-Za-z0-9_]{20,240})$/

export function sourcesFile() {
  return join(inkboardHome(), 'inkboard', 'sources.json')
}

export function isWereadKey(value) {
  return typeof value === 'string' && WEREAD_KEY.test(value.trim())
}

export function isGetnoteKey(value) {
  return typeof value === 'string' && GETNOTE_KEY.test(value.trim())
}

export function isGetnoteClient(value) {
  return typeof value === 'string' && GETNOTE_CLIENT.test(value.trim())
}

/** One pasted block from the open platform, not two separate fields. */
export function parseGetnotePaste(text) {
  const raw = String(text ?? '')
  const clientId = raw.match(/cli_[A-Za-z0-9_-]{4,80}/)?.[0] ?? ''
  const key = raw.match(/gk_(?:live_)?[A-Za-z0-9_.-]{8,200}/)?.[0] ?? ''
  return { clientId, key }
}

export function isGithubToken(value) {
  return typeof value === 'string' && GITHUB_TOKEN.test(value.trim())
}

export async function readSources() {
  try {
    const raw = JSON.parse(await readFile(sourcesFile(), 'utf8'))
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch (error) {
    if (error?.code === 'ENOENT') return {}
    throw error
  }
}

export async function writeSources(next) {
  const file = sourcesFile()
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 })
  await rename(temporary, file)
}

/** `wrk-ABCD…pQAA`: enough to recognise a key, not enough to use it. */
export function maskKey(key) {
  const text = String(key ?? '')
  if (text.length < 12) return text === '' ? '' : '••••'
  return `${text.slice(0, 8)}…${text.slice(-4)}`
}

export async function wereadPulls() {
  const sources = await readSources()
  const saved = sources?.weread?.pulls
  return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

export async function markWereadPull(bookId, at = Date.now()) {
  const id = String(bookId ?? '').trim()
  if (id === '') return
  const sources = await readSources()
  const weread = sources?.weread
  if (weread === null || typeof weread !== 'object') return
  const pulls = weread.pulls !== null && typeof weread.pulls === 'object' ? { ...weread.pulls } : {}
  pulls[id] = at
  await writeSources({ ...sources, weread: { ...weread, pulls } })
}

export async function getWereadKey() {
  const sources = await readSources()
  const key = sources?.weread?.key
  return isWereadKey(key) ? key.trim() : ''
}

export async function setWereadKey(key) {
  const sources = await readSources()
  const next = { ...sources }
  if (key === '') {
    delete next.weread
  } else {
    if (!isWereadKey(key)) throw new Error('invalid-weread-key')
    next.weread = { key: key.trim(), savedAt: Date.now() }
  }
  await writeSources(next)
  return next
}

/** What the browser is allowed to know about a source. */
export async function getnotePulls() {
  const sources = await readSources()
  const saved = sources?.getnote?.pulls
  return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

export async function markGetnotePull(topicId, at = Date.now()) {
  const id = String(topicId ?? '').trim()
  if (id === '') return
  const sources = await readSources()
  const saved = sources?.getnote
  if (saved === null || typeof saved !== 'object') return
  const pulls = saved.pulls !== null && typeof saved.pulls === 'object' ? { ...saved.pulls } : {}
  pulls[id] = at
  await writeSources({ ...sources, getnote: { ...saved, pulls } })
}

export async function getGetnote() {
  const sources = await readSources()
  const saved = sources?.getnote
  const key = isGetnoteKey(saved?.key) ? saved.key.trim() : ''
  const clientId = isGetnoteClient(saved?.clientId) ? saved.clientId.trim() : ''
  return key !== '' && clientId !== '' ? { key, clientId } : null
}

export async function setGetnote(clientId, key) {
  const sources = await readSources()
  const next = { ...sources }
  if (key === '' && clientId === '') {
    delete next.getnote
  } else {
    if (!isGetnoteClient(clientId) || !isGetnoteKey(key)) throw new Error('invalid-getnote')
    next.getnote = { clientId: clientId.trim(), key: key.trim(), savedAt: Date.now() }
  }
  await writeSources(next)
  return next
}

export async function githubPulls() {
  const sources = await readSources()
  const saved = sources?.github?.pulls
  return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

export async function markGithubPull(repo, at = Date.now()) {
  const id = String(repo ?? '').trim()
  if (id === '') return
  const sources = await readSources()
  const saved = sources?.github
  if (saved === null || typeof saved !== 'object') return
  const pulls = saved.pulls !== null && typeof saved.pulls === 'object' ? { ...saved.pulls } : {}
  pulls[id] = at
  await writeSources({ ...sources, github: { ...saved, pulls } })
}

export async function getGithub() {
  const sources = await readSources()
  const token = sources?.github?.token
  return isGithubToken(token) ? token.trim() : ''
}

export async function setGithub(token) {
  const sources = await readSources()
  const next = { ...sources }
  if (token === '') {
    delete next.github
  } else {
    if (!isGithubToken(token)) throw new Error('invalid-github')
    next.github = { token: token.trim(), savedAt: Date.now() }
  }
  await writeSources(next)
  return next
}

export async function sourceStatus() {
  const key = await getWereadKey()
  const getnote = await getGetnote()
  const github = await getGithub()
  return {
    weread: {
      configured: key !== '',
      hint: key === '' ? '' : maskKey(key),
    },
    getnote: {
      configured: getnote !== null,
      hint: getnote === null ? '' : maskKey(getnote.clientId),
    },
    github: {
      configured: github !== '',
      hint: github === '' ? '' : maskKey(github),
    },
  }
}
