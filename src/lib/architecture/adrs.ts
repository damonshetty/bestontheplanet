import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

export type ArchitectureAdr = {
  slug: string
  title: string
  status: string
  body: string
}

const STATUS = /^Status:\s*(.+)\s*$/

export function parseAdr(slug: string, markdown: string): ArchitectureAdr {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const titleLine = lines.find((line) => line.startsWith('# '))
  if (!titleLine) throw new Error(`${slug} has no title`)
  const statusLine = lines.find((line) => STATUS.test(line))
  if (!statusLine) throw new Error(`${slug} has no status`)
  const status = statusLine.match(STATUS)![1].trim()
  const body = lines
    .filter((line) => line !== titleLine && line !== statusLine)
    .join('\n')
    .trim()
  return { slug, title: titleLine.slice(2).trim(), status, body }
}

export function loadAdrs(dir = path.join(process.cwd(), 'docs/adr')): ArchitectureAdr[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => parseAdr(name.replace(/\.md$/, ''), readFileSync(path.join(dir, name), 'utf8')))
}

/** A small slice of the ADR markdown: paragraphs, lists, and links. */
export function adrBlocks(body: string): AdrBlock[] {
  const blocks: AdrBlock[] = []
  let list: string[] | null = null
  const flush = () => {
    if (list) {
      blocks.push({ type: 'list', items: list })
      list = null
    }
  }
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line) {
      flush()
      continue
    }
    if (line.startsWith('- ')) {
      list = list ?? []
      list.push(line.slice(2))
      continue
    }
    flush()
    blocks.push({ type: 'p', text: line })
  }
  flush()
  return blocks
}

export type AdrBlock = { type: 'p'; text: string } | { type: 'list'; items: string[] }

const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[a-z0-9/-]*)\)/g

export function linkParts(text: string): Array<{ kind: 'text'; text: string } | { kind: 'link'; text: string; href: string }> {
  const parts: Array<{ kind: 'text'; text: string } | { kind: 'link'; text: string; href: string }> = []
  let last = 0
  for (const match of text.matchAll(LINK)) {
    const index = match.index ?? 0
    if (index > last) parts.push({ kind: 'text', text: text.slice(last, index) })
    parts.push({ kind: 'link', text: match[1], href: match[2] })
    last = index + match[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}
