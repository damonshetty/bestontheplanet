import { createSign } from 'node:crypto'

/** Commits from the nightly job use this identity and no other. */
export const NOREPLY_AUTHOR = {
  name: 'Grok Bot',
  email: 'damonshetty@users.noreply.github.com',
} as const

export const COMMIT_MESSAGE = `Refresh the forecast track

Scores finished matches and locks fixtures that have not started. Probabilities only.`

const USER_AGENT = 'bestontheplanet-refresh'

export class FastForwardError extends Error {
  constructor(message = 'The branch moved. Refusing to overwrite it.') {
    super(message)
    this.name = 'FastForwardError'
  }
}

export type CommitFile = { path: string; content: string }

export type GitHubRequest = (path: string, init?: { method?: string; body?: unknown }) => Promise<unknown>

export function commitBody(input: { treeSha: string; parentSha: string; message?: string; date?: string }) {
  const person = { ...NOREPLY_AUTHOR, date: input.date ?? new Date().toISOString() }
  return {
    message: input.message ?? COMMIT_MESSAGE,
    tree: input.treeSha,
    parents: [input.parentSha],
    author: person,
    committer: person,
  }
}

export function repositoryParts(repository: string): { owner: string; repo: string } {
  const match = /^([\w.-]+)\/([\w.-]+)$/.exec(repository)
  if (!match) throw new Error('GITHUB_REPOSITORY must look like owner/name.')
  return { owner: match[1]!, repo: match[2]! }
}

export function branchName(branch: string): string {
  if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes('..')) {
    throw new Error('GITHUB_BRANCH is not a branch name this job will update.')
  }
  return branch
}

/**
 * A fine-grained PAT, or a GitHub App installation token minted for this run.
 * A dry run returns nothing and does not call GitHub, even when a token is present.
 */
export async function resolveWriteToken(input: {
  dryRun: boolean
  writer?: string
  pat?: string
  appId?: string
  installationId?: string
  privateKey?: string
  fetchImpl?: typeof fetch
}): Promise<string | undefined> {
  if (input.dryRun) return undefined
  if (input.writer === 'app') {
    if (!input.appId || !input.installationId || !input.privateKey) {
      throw new Error('The GitHub App id, installation id and private key are required. They are not in the repository.')
    }
    return mintInstallationToken(input.appId, input.installationId, input.privateKey, input.fetchImpl)
  }
  const pat = input.pat?.trim()
  if (!pat) throw new Error('The contents token is missing. It belongs in Key Vault, not in the repository.')
  return pat
}

export async function mintInstallationToken(appId: string, installationId: string, privateKey: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const jwt = appJwt(appId, normalisePem(privateKey))
  const response = await fetchImpl(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
    method: 'POST',
    headers: githubHeaders(jwt),
  })
  if (!response.ok) {
    throw new Error(`GitHub App token request failed (${response.status}). The private key was not logged.`)
  }
  const body = (await response.json()) as { token?: string }
  if (!body.token) throw new Error('GitHub App token response had no token.')
  return body.token
}

export function appJwt(appId: string, privateKey: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64url(JSON.stringify({ iat: nowSeconds - 60, exp: nowSeconds + 9 * 60, iss: appId }))
  const data = `${header}.${payload}`
  const sign = createSign('RSA-SHA256')
  sign.update(data)
  sign.end()
  return `${data}.${sign.sign(normalisePem(privateKey)).toString('base64url')}`
}

export function normalisePem(value: string): string {
  const trimmed = value.trim()
  if (trimmed.includes('\n')) return trimmed
  return trimmed.replace(/\\n/g, '\n')
}

export function githubRequest(token: string, fetchImpl: typeof fetch = fetch): GitHubRequest {
  return async (apiPath, init) => {
    const response = await fetchImpl(`https://api.github.com${apiPath}`, {
      method: init?.method ?? 'GET',
      headers: githubHeaders(token),
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    })
    if (!response.ok) {
      throw new Error(`GitHub ${response.status} for ${apiPath}`)
    }
    if (response.status === 204) return null
    return response.json()
  }
}

export async function readBranchFiles(
  request: GitHubRequest,
  repository: string,
  branch: string,
  paths: string[],
): Promise<{ sha: string; files: Record<string, string> }> {
  const { owner, repo } = repositoryParts(repository)
  const refName = branchName(branch)
  const ref = (await request(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(refName).replace(/%2F/g, '/')}`)) as {
    object?: { sha?: string }
  }
  const sha = ref.object?.sha
  if (!sha) throw new Error('GitHub did not return the branch SHA.')
  const commit = (await request(`/repos/${owner}/${repo}/git/commits/${sha}`)) as { tree?: { sha?: string } }
  const treeSha = commit.tree?.sha
  if (!treeSha) throw new Error('GitHub did not return the tree SHA.')
  const tree = (await request(`/repos/${owner}/${repo}/git/trees/${treeSha}?recursive=1`)) as {
    truncated?: boolean
    tree?: { path?: string; sha?: string; type?: string }[]
  }
  if (tree.truncated) throw new Error('GitHub truncated the tree. Refusing to guess at the missing files.')
  const byPath = new Map((tree.tree ?? []).filter((entry) => entry.type === 'blob' && entry.path && entry.sha).map((entry) => [entry.path!, entry.sha!]))
  const files: Record<string, string> = {}
  for (const filePath of paths) {
    const blobSha = byPath.get(filePath)
    if (!blobSha) throw new Error(`GitHub branch is missing ${filePath}.`)
    const blob = (await request(`/repos/${owner}/${repo}/git/blobs/${blobSha}`)) as { content?: string; encoding?: string }
    if (!blob.content || blob.encoding !== 'base64') throw new Error(`GitHub blob for ${filePath} was not base64.`)
    files[filePath] = Buffer.from(blob.content.replace(/\n/g, ''), 'base64').toString('utf8')
  }
  return { sha, files }
}

export async function commitFiles(input: {
  request: GitHubRequest
  repository: string
  branch: string
  parentSha: string
  files: CommitFile[]
  message?: string
  date?: string
}): Promise<string> {
  if (input.files.length === 0) throw new Error('Nothing to commit.')
  const { owner, repo } = repositoryParts(input.repository)
  const refName = branchName(input.branch)
  const parent = (await input.request(`/repos/${owner}/${repo}/git/commits/${input.parentSha}`)) as { tree?: { sha?: string } }
  const baseTree = parent.tree?.sha
  if (!baseTree) throw new Error('GitHub did not return the parent tree.')
  const blobs: { path: string; sha: string }[] = []
  for (const file of input.files) {
    const created = (await input.request(`/repos/${owner}/${repo}/git/blobs`, {
      method: 'POST',
      body: { content: file.content, encoding: 'utf-8' },
    })) as { sha?: string }
    if (!created.sha) throw new Error(`GitHub did not return a blob SHA for ${file.path}.`)
    blobs.push({ path: file.path, sha: created.sha })
  }
  const tree = (await input.request(`/repos/${owner}/${repo}/git/trees`, {
    method: 'POST',
    body: {
      base_tree: baseTree,
      tree: blobs.map((blob) => ({ path: blob.path, mode: '100644', type: 'blob', sha: blob.sha })),
    },
  })) as { sha?: string }
  if (!tree.sha) throw new Error('GitHub did not return a tree SHA.')
  const body = commitBody({ treeSha: tree.sha, parentSha: input.parentSha, message: input.message, date: input.date })
  const commit = (await input.request(`/repos/${owner}/${repo}/git/commits`, { method: 'POST', body })) as { sha?: string }
  if (!commit.sha) throw new Error('GitHub did not return a commit SHA.')
  try {
    await input.request(`/repos/${owner}/${repo}/git/refs/heads/${refName}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('422') || message.includes('409')) throw new FastForwardError()
    throw error
  }
  return commit.sha
}

function githubHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'user-agent': USER_AGENT,
    'x-github-api-version': '2022-11-28',
    'content-type': 'application/json',
  }
}

function base64url(value: string): string {
  return Buffer.from(value).toString('base64url')
}
