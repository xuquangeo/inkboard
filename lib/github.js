/**
 * Read-only GitHub access for one personal token.
 * Lists the user's own repos, then reads a few Markdown files on demand.
 */
const API = 'https://api.github.com'

export class GithubError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GithubError'
    this.code = code
  }
}

async function githubCall(token, path, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(`${API}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'user-agent': 'dsh-inkboard',
      'x-github-api-version': '2022-11-28',
    },
  })
  if (response.status === 401 || response.status === 403) {
    throw new GithubError('unauthorized', 'GitHub 没有接受这个 Token。需要 repo 读取权限。')
  }
  if (response.status === 404) throw new GithubError('not-found', '找不到这个仓库，或 Token 没有权限。')
  if (!response.ok) throw new GithubError('failed', 'GitHub 没有读到。')
  return response.json()
}

export async function verifyGithub(token, fetchImpl = globalThis.fetch) {
  const user = await githubCall(token, '/user', fetchImpl)
  return { login: String(user?.login ?? '') }
}

export async function listRepos(token, fetchImpl = globalThis.fetch) {
  const rows = await githubCall(token, '/user/repos?per_page=30&sort=updated&affiliation=owner', fetchImpl)
  return (Array.isArray(rows) ? rows : []).slice(0, 30)
    .map((row) => ({
      fullName: String(row?.full_name ?? ''),
      description: String(row?.description ?? '').slice(0, 160),
      updated: String(row?.updated_at ?? ''),
    }))
    .filter((row) => row.fullName !== '')
}

function decodeContent(payload) {
  if (payload === null || typeof payload !== 'object' || payload.encoding !== 'base64') return ''
  return Buffer.from(String(payload.content ?? ''), 'base64').toString('utf8')
}

/** Markdown files near the top of one repo. A later pull skips files already on the board. */
export async function repoNotes(token, repo, fetchImpl = globalThis.fetch) {
  const tree = await githubCall(token, `/repos/${repo}/git/trees/HEAD?recursive=1`, fetchImpl)
  const files = (Array.isArray(tree?.tree) ? tree.tree : [])
    .filter((item) => item?.type === 'blob' && /\.md$/i.test(String(item.path ?? '')) && String(item.path).split('/').length <= 3)
    .slice(0, 24)
  const notes = []
  for (const file of files) {
    const path = String(file.path)
    const encoded = path.split('/').map((part) => encodeURIComponent(part)).join('/')
    const payload = await githubCall(token, `/repos/${repo}/contents/${encoded}`, fetchImpl)
    const text = decodeContent(payload).slice(0, 8_000)
    if (text.trim() === '') continue
    const title = text.split('\n').map((line) => line.replace(/^#+\s*/, '').trim()).find((line) => line !== '') || path
    notes.push({ title: title.slice(0, 200), body: text, path })
  }
  return notes
}
