/**
 * WeRead (微信读书) Agent Gateway.
 *
 * One POST endpoint with an `api_name` field; every call must carry
 * `skill_version`. Business parameters are flat on the body, not nested.
 * Docs: https://github.com/Tencent/WeChatReading
 */

const GATEWAY = 'https://i.weread.qq.com/api/agent/gateway'
const SKILL_VERSION = '1.0.6'
const PAGE_SIZE = 100
const MAX_PAGES = 6
const TIMEOUT_MS = 20_000

export class WereadError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'WereadError'
    this.code = code
  }
}

function timeoutSignal() {
  return typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined
}

/** One gateway call. `fetchImpl` exists so tests can run offline. */
export async function wereadCall(key, apiName, params = {}, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') throw new WereadError('no-fetch', '这个运行环境不能联网。')
  let response
  try {
    response = await fetchImpl(GATEWAY, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ api_name: apiName, ...params, skill_version: SKILL_VERSION }),
      signal: timeoutSignal(),
    })
  } catch (error) {
    throw new WereadError('network', `连不上微信读书：${error instanceof Error ? error.message : String(error)}`)
  }
  if (response.status === 401 || response.status === 403) throw new WereadError('unauthorized', 'API Key 无效或已重置。')
  if (response.status === 429) throw new WereadError('rate-limited', '请求太频繁，稍后再试。')
  if (!response.ok) throw new WereadError('http', `微信读书返回 ${response.status}。`)
  let data
  try {
    data = await response.json()
  } catch {
    throw new WereadError('bad-json', '微信读书返回的不是 JSON。')
  }
  if (data !== null && typeof data === 'object' && data.errcode !== undefined && Number(data.errcode) !== 0) {
    throw new WereadError('api', String(data.errmsg ?? `接口错误 ${data.errcode}`))
  }
  return data ?? {}
}

const COVER_HOSTS = new Set([
  'cdn.weread.qq.com',
  'res.weread.qq.com',
  'wfqqreader-1252317822.image.myqcloud.com',
])

/** Only WeRead cover URLs are safe to proxy or store. */
export function safeCoverUrl(value) {
  try {
    const url = new URL(String(value ?? ''))
    if (url.protocol !== 'https:' || !COVER_HOSTS.has(url.hostname)) return ''
    return url.toString()
  } catch {
    return ''
  }
}

function bookRow(entry) {
  const info = entry?.book ?? {}
  return {
    bookId: String(entry?.bookId ?? ''),
    title: String(info.title ?? '未命名'),
    author: String(info.author ?? ''),
    cover: safeCoverUrl(info.cover),
    highlights: Number(entry?.noteCount) || 0,
    thoughts: Number(entry?.reviewCount) || 0,
    bookmarks: Number(entry?.bookmarkCount) || 0,
    sort: Number(entry?.sort) || 0,
    finishReading: Number(entry?.markedStatus) === 1,
    progress: Number(entry?.readingProgress) || 0,
  }
}

/** Books that have notes, newest first. */
export async function listNotebooks(key, options = {}) {
  const books = []
  let lastSort
  let total = 0
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = await wereadCall(key, '/user/notebooks', {
      count: PAGE_SIZE,
      ...(lastSort === undefined ? {} : { lastSort }),
    }, options)
    total = Number(body.totalBookCount) || total
    for (const entry of Array.isArray(body.books) ? body.books : []) {
      const row = bookRow(entry)
      if (row.bookId !== '') books.push(row)
    }
    if (Number(body.hasMore) !== 1) break
    const last = Array.isArray(body.books) && body.books.length > 0
      ? Number(body.books[body.books.length - 1].sort)
      : NaN
    if (!Number.isFinite(last) || last === lastSort) break
    lastSort = last
  }
  return { total: total || books.length, books }
}

function chapterOf(chapters, uid) {
  return chapters.get(String(uid ?? '')) ?? null
}

/** Popular highlights: the passages many readers marked. Fixed at 20 by WeRead. */
export async function popularMarks(key, bookId, options = {}) {
  const body = await wereadCall(key, '/book/bestbookmarks', { bookId, chapterUid: 0 }, options)
  const chapters = new Map()
  for (const chapter of Array.isArray(body.chapters) ? body.chapters : []) {
    if (chapter?.chapterUid !== undefined) {
      chapters.set(String(chapter.chapterUid), {
        title: String(chapter.title ?? ''),
        idx: Number(chapter.chapterIdx) || 0,
      })
    }
  }
  const popular = []
  for (const item of Array.isArray(body.items) ? body.items : []) {
    const text = String(item?.markText ?? '').trim()
    if (text === '') continue
    const chapter = chapterOf(chapters, item?.chapterUid)
    popular.push({
      id: String(item?.bookmarkId ?? ''),
      text,
      chapter: chapter?.title ?? '',
      chapterIdx: chapter?.idx || 0,
      range: String(item?.range ?? ''),
      count: Number(item?.totalCount) || 0,
    })
  }
  return popular
}

/** Public reviews by other readers. One page, newest, capped so a book cannot flood the board. */
export async function publicReviews(key, bookId, options = {}) {
  const body = await wereadCall(key, '/review/list', {
    bookId, reviewListType: 3, count: 20, maxIdx: 0,
  }, options)
  const reviews = []
  for (const entry of Array.isArray(body.reviews) ? body.reviews : []) {
    const review = entry?.review?.review ?? entry?.review ?? {}
    const content = String(review.content ?? '').trim()
    if (content === '') continue
    const stars = Number(review.star)
    reviews.push({
      id: String(review.reviewId ?? entry?.review?.reviewId ?? ''),
      text: content,
      author: String(review.author?.name ?? ''),
      stars: Number.isFinite(stars) ? stars : 0,
      chapter: String(review.chapterName ?? ''),
    })
  }
  return reviews
}

/** Highlights and personal thoughts for one book. */
export async function bookNotes(key, bookId, options = {}) {
  const wantHighlights = options.highlights !== false
  const wantThoughts = options.thoughts !== false
  const wantPopular = options.popular === true
  const wantReviews = options.reviews === true
  if (!wantHighlights && !wantThoughts && !wantPopular && !wantReviews) {
    return { highlights: [], thoughts: [], popular: [], reviews: [] }
  }

  const marks = wantHighlights
    ? await wereadCall(key, '/book/bookmarklist', { bookId }, options)
    : { updated: [], chapters: [] }
  const chapters = new Map()
  for (const chapter of Array.isArray(marks.chapters) ? marks.chapters : []) {
    if (chapter?.chapterUid !== undefined) {
      chapters.set(String(chapter.chapterUid), {
        title: String(chapter.title ?? ''),
        idx: Number(chapter.chapterIdx) || 0,
      })
    }
  }
  const highlights = []
  for (const item of Array.isArray(marks.updated) ? marks.updated : []) {
    const text = String(item?.markText ?? '').trim()
    if (text === '') continue
    const chapter = chapters.get(String(item?.chapterUid ?? ''))
    highlights.push({
      id: String(item?.bookmarkId ?? ''),
      text,
      chapter: chapter?.title ?? '',
      chapterIdx: Number(item?.chapterIdx) || chapter?.idx || 0,
      range: String(item?.range ?? ''),
    })
  }

  const thoughts = []
  let synckey = 0
  for (let page = 0; wantThoughts && page < MAX_PAGES; page += 1) {
    const body = await wereadCall(key, '/review/list/mine', { bookid: bookId, count: PAGE_SIZE, synckey }, options)
    for (const entry of Array.isArray(body.reviews) ? body.reviews : []) {
      const review = entry?.review ?? {}
      const content = String(review.content ?? '').trim()
      if (content === '') continue
      thoughts.push({
        id: String(review.reviewId ?? ''),
        text: content,
        abstract: String(review.abstract ?? '').trim(),
        chapter: String(review.chapterTitle || review.chapterName || ''),
        chapterIdx: Number(review.chapterIdx) || 0,
        range: String(review.range ?? ''),
      })
    }
    if (Number(body.hasMore) !== 1) break
    const next = Number(body.synckey) || 0
    if (next === 0 || next === synckey) break
    synckey = next
  }
  const popular = wantPopular ? await popularMarks(key, bookId, options) : []
  const reviews = wantReviews ? await publicReviews(key, bookId, options) : []
  return { highlights, thoughts, popular, reviews }
}

/** Single call used when saving a key: it fails fast on a bad key. */
export async function verifyKey(key, options = {}) {
  const body = await wereadCall(key, '/user/notebooks', { count: 1 }, options)
  return { books: Number(body.totalBookCount) || 0 }
}
