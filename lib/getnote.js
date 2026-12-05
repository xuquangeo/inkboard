/**
 * Read-only client for 得到大脑 (Get笔记) OpenAPI.
 *
 * Docs: https://www.biji.com/openapi
 * Auth is a Client ID plus an API key. Note ids are 64-bit integers, so the
 * raw body is rewritten before JSON.parse or the id silently loses precision.
 */
const BASE = 'https://openapi.biji.com'

export class GetnoteError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GetnoteError'
    this.code = code
  }
}

/** Keep 64-bit ids as strings. Shorter numbers stay numbers. */
export function parseGetnote(text) {
  const safe = String(text).replace(
    /"(id|note_id|parent_id|follow_id|live_id)"\s*:\s*(-?\d{16,})/g,
    '"$1":"$2"',
  )
  return JSON.parse(safe)
}

export function notesFromPayload(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : (payload ?? {})
  const list = root.notes ?? root.list ?? root.items ?? []
  const notes = []
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item === null || typeof item !== 'object') continue
      const id = String(item.note_id ?? item.id ?? '').trim()
      if (id === '') continue
      const content = String(item.content ?? item.summary ?? item.excerpt ?? '').trim()
      const title = String(item.title ?? '').trim()
      notes.push({
        id,
        title: (title || content.split('\n').find((line) => line.trim() !== '') || '未命名笔记').slice(0, 200),
        type: String(item.note_type ?? ''),
        excerpt: content.replace(/\s+/g, ' ').slice(0, 80),
        content,
        updated: String(item.updated_at ?? item.created_at ?? ''),
      })
    }
  }
  const page = root.pagination && typeof root.pagination === 'object' ? root.pagination : root
  return {
    notes,
    cursor: String(page.cursor ?? page.next_cursor ?? ''),
    hasMore: page.has_more === true,
  }
}

export async function getnoteCall(clientId, key, path, query, fetchImpl = globalThis.fetch) {
  const url = new URL(`${BASE}${path}`)
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue
    url.searchParams.set(name, String(value))
  }
  let response
  try {
    response = await fetchImpl(url, {
      headers: {
        accept: 'application/json',
        authorization: key,
        'x-client-id': clientId,
      },
    })
  } catch (error) {
    throw new GetnoteError('network', error instanceof Error ? error.message : 'network')
  }
  const text = await response.text()
  let payload = null
  try {
    payload = text === '' ? null : parseGetnote(text)
  } catch {
    payload = null
  }
  if (response.status === 401 || response.status === 403) {
    throw new GetnoteError('unauthorized', '得到大脑没有接受这组 Client ID 和 API Key。')
  }
  if (!response.ok || payload?.success === false) {
    const error = payload?.error
    const message = typeof payload?.message === 'string' && payload.message !== ''
      ? payload.message
      : typeof error === 'string' && error !== ''
        ? error
        : typeof error?.message === 'string' && error.message !== ''
          ? error.message
          : `得到大脑返回 ${response.status}`
    throw new GetnoteError('upstream', message)
  }
  return payload
}

export function topicsFromPayload(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : (payload ?? {})
  const list = root.topics ?? root.list ?? root.items ?? []
  const topics = []
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item === null || typeof item !== 'object') continue
      const id = String(item.topic_id_alias ?? item.topic_id ?? item.id ?? '').trim()
      if (id === '') continue
      const stats = item.stats && typeof item.stats === 'object' ? item.stats : {}
      topics.push({
        id,
        name: String(item.name ?? item.title ?? '未命名知识库').slice(0, 120),
        description: String(item.description ?? '').replace(/\s+/g, ' ').slice(0, 80),
        notes: Number(stats.note_count ?? item.note_count) || 0,
        updated: String(item.updated_at ?? item.created_at ?? ''),
      })
    }
  }
  return {
    topics,
    page: Number(root.page) || 1,
    hasMore: root.has_more === true,
  }
}

export async function listTopics(clientId, key, page = 1, fetchImpl = globalThis.fetch) {
  const payload = await getnoteCall(clientId, key, '/open/api/v1/resource/knowledge/list', { page }, fetchImpl)
  return topicsFromPayload(payload)
}

export async function topicNotes(clientId, key, topicId, page = 1, fetchImpl = globalThis.fetch) {
  const payload = await getnoteCall(clientId, key, '/open/api/v1/resource/knowledge/notes', {
    topic_id: topicId,
    page,
  }, fetchImpl)
  return notesFromPayload(payload)
}

export async function listNotes(clientId, key, cursor = '', fetchImpl = globalThis.fetch) {
  const payload = await getnoteCall(clientId, key, '/open/api/v1/resource/note/list', {
    page_size: 20,
    cursor: cursor || undefined,
  }, fetchImpl)
  return notesFromPayload(payload)
}

const AUDIO_TYPES = new Set([
  'audio', 'local_audio', 'class_audio', 'meeting', 'internal_record',
  'recorder_audio', 'recorder_flash_audio',
])

function textOf(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Verbatim speech. AI summary in `content` is not the transcript. */
export function transcriptOf(note) {
  if (note === null || typeof note !== 'object') return ''
  const audio = note.audio && typeof note.audio === 'object' ? note.audio : null
  const original = textOf(audio?.original)
  if (original !== '') return original
  const sentences = Array.isArray(audio?.sentences) ? audio.sentences : []
  const lines = []
  for (const item of sentences) {
    if (item === null || typeof item !== 'object') continue
    const line = textOf(item.text ?? item.content ?? item.sentence)
    if (line !== '') lines.push(line)
  }
  return lines.join('\n')
}

export function isAudioNote(type) {
  return AUDIO_TYPES.has(String(type ?? ''))
}

export async function noteDetail(clientId, key, noteId, fetchImpl = globalThis.fetch) {
  const payload = await getnoteCall(clientId, key, '/open/api/v1/resource/note/detail', {
    id: noteId,
  }, fetchImpl)
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : (payload ?? {})
  const note = data.note ?? data.item ?? (data.note_id || data.id || data.content || data.title ? data : null)
  if (note === null || typeof note !== 'object') return null
  const listed = notesFromPayload({ data: { notes: [note] } }).notes[0] ?? null
  if (listed === null) return null
  return {
    ...listed,
    type: String(note.note_type ?? listed.type ?? ''),
    summary: listed.content,
    transcript: transcriptOf(note),
  }
}
