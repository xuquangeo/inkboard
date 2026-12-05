const status = document.querySelector('#status')
const page = document.querySelector('#page')
const pageTitle = document.querySelector('#page-title')
const pageUrl = document.querySelector('#page-url')
const pageNote = document.querySelector('#page-note')
const cards = document.querySelector('#cards')
const cardList = document.querySelector('#card-list')
const form = document.querySelector('#save-form')
const board = document.querySelector('#board')
const save = document.querySelector('#save')
const error = document.querySelector('#error')

let captured = null

function showError(message) {
  error.hidden = false
  error.textContent = message
  status.hidden = true
}

function ask(message) {
  return chrome.runtime.sendMessage(message)
}

function fill(preview) {
  captured = preview.page
  status.hidden = true
  page.hidden = false
  cards.hidden = false
  form.hidden = false
  pageTitle.textContent = preview.page.title || '这一页没有标题'
  pageUrl.textContent = preview.page.url || ''
  const selected = preview.page.selection || ''
  pageNote.hidden = !preview.thin && selected === ''
  pageNote.textContent = selected !== ''
    ? '已带上你选中的文字。'
    : '这一页没抽出正文。可以先选中一句再点插件，或仍只存标题和链接。'
  cardList.replaceChildren(...preview.cards.map((card) => {
    const item = document.createElement('article')
    item.className = 'card'
    const title = document.createElement('strong')
    title.textContent = card.title
    const body = document.createElement('span')
    body.textContent = card.body
    item.append(title, body)
    return item
  }))
  const stored = preview.boardId
  board.replaceChildren(...preview.boards.map((item) => {
    const option = document.createElement('option')
    option.value = item.id
    option.textContent = item.path || item.title
    option.selected = item.id === stored
    return option
  }))
  if (preview.boards.length === 0) showError('还没有可存的白板。先在智慧白板里建一块。')
  save.disabled = preview.boards.length === 0
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (captured === null) return
  error.hidden = true
  save.disabled = true
  save.textContent = '正在存入…'
  const result = await ask({ type: 'save', board: board.value, page: captured })
  if (result?.ok !== true) {
    save.disabled = false
    save.textContent = '存入这块白板'
    showError(result?.error || '没存上。')
    return
  }
  status.hidden = false
  status.textContent = result.created === 0
    ? `「${result.boardTitle}」里已经有同样的卡片。`
    : `已存入「${result.boardPath}」${result.created} 张。白板如果正开着，刷新一次才能看见。`
  form.hidden = true
  save.disabled = false
  save.textContent = '存入这块白板'
})

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
if (!tab?.id || !/^https?:/.test(tab.url || '')) {
  showError('这个页面不能摘。打开一篇普通网页后再点。')
} else {
  const preview = await ask({ type: 'preview', tabId: tab.id })
  if (preview?.ok !== true) showError(preview?.error || '没读到这一页。')
  else fill(preview)
}
