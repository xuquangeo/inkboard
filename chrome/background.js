const HOST = 'com.quanyi.inkboard'

let port = null
let queue = Promise.resolve()

function disconnect() {
  port = null
}

function connect() {
  if (port !== null) return port
  port = chrome.runtime.connectNative(HOST)
  port.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message || '没连上本机白板。'
    for (const waiting of pending.values()) {
      clearTimeout(waiting.timer)
      waiting.resolve({ ok: false, error: reason })
    }
    pending.clear()
    disconnect()
  })
  port.onMessage.addListener((message) => {
    const id = message?.id
    const waiting = pending.get(id)
    if (waiting === undefined) return
    pending.delete(id)
    clearTimeout(waiting.timer)
    waiting.resolve(message)
  })
  return port
}

const pending = new Map()
let nextId = 1

function ask(message) {
  const id = nextId
  nextId += 1
  const job = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('本机桥没有回应。'))
    }, 12000)
    pending.set(id, { resolve, reject, timer })
    try {
      connect().postMessage({ ...message, id })
    } catch (error) {
      pending.delete(id)
      clearTimeout(timer)
      reject(error)
    }
  })
  queue = queue.then(() => job, () => job)
  return job
}

function hostError() {
  const reason = chrome.runtime.lastError?.message || ''
  if (reason.includes('not found') || reason.includes('Specified native messaging host')) {
    return '本机桥没装上。先在终端确认 inkboard-capture-host 存在。'
  }
  return reason === '' ? '没连上本机白板。' : reason
}

async function pageOf(tabId) {
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const textOf = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max)
      const title = textOf(
        document.querySelector('meta[property="og:title"]')?.content || document.title,
        180,
      )
      const canonical = document.querySelector('link[rel="canonical"]')?.href || location.href
      const selection = textOf(window.getSelection?.().toString(), 1200)
      const root = document.querySelector('article') || document.querySelector('main') || document.body
      const text = String(root?.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000)
      const images = []
      const seen = new Set()
      const push = (url, alt, caption) => {
        const clean = textOf(url, 800)
        if (!/^https?:\/\//.test(clean) || seen.has(clean) || images.length >= 1) return
        seen.add(clean)
        images.push({ url: clean, alt: textOf(alt, 180), caption: textOf(caption, 180) })
      }
      push(document.querySelector('meta[property="og:image"]')?.content, '', '')
      for (const image of [...document.images]) {
        if (image.naturalWidth < 240 || image.naturalHeight < 140) continue
        const figure = image.closest('figure')
        push(image.currentSrc || image.src, image.alt, figure?.querySelector('figcaption')?.innerText)
      }
      return { url: canonical, title, selection, text, images }
    },
  })
  return injected?.result ?? null
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const run = async () => {
    if (message?.type === 'preview') {
      const page = await pageOf(message.tabId)
      if (page === null) return { ok: false, error: '这个页面读不到。' }
      const preview = await ask({ type: 'preview', page })
      if (preview.ok !== true) return { ok: false, error: preview.error || hostError() }
      return { ...preview, page }
    }
    if (message?.type === 'save') {
      const saved = await ask({ type: 'save', board: message.board, page: message.page })
      return saved.ok === true ? saved : { ok: false, error: saved.error || '没存上。' }
    }
    return { ok: false, error: '不认识这个请求。' }
  }
  run().then(sendResponse).catch((error) => {
    disconnect()
    sendResponse({ ok: false, error: error instanceof Error ? error.message : hostError() })
  })
  return true
})
