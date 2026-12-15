export type DocumentKind = 'markdown' | 'text' | 'code'

export interface DetectedDocument {
  kind: DocumentKind
  language?: string
}

export interface DocumentNote {
  id: string
  quote: string
  prefix: string
  suffix: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface NotesParseResult {
  body: string
  notes: DocumentNote[]
  hasBlock: boolean
  rawBlock: string | null
  parseError?: string
}

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'mkd'])

const TEXT_EXTENSIONS = new Set([
  'txt',
  'text',
  'log',
  'ini',
  'conf',
  'cfg',
  'env',
  'gitignore',
  'editorconfig'
])

const CODE_LANGUAGES: Record<string, string> = {
  java: 'java',
  sql: 'sql',
  py: 'python',
  pyw: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  jsonc: 'json',
  html: 'html',
  htm: 'html',
  vue: 'html',
  svelte: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  xml: 'xml',
  svg: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ps1: 'powershell',
  bat: 'batch',
  cmd: 'batch',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  php: 'php',
  rb: 'ruby',
  kt: 'kotlin',
  kts: 'kotlin',
  swift: 'swift',
  scala: 'scala',
  lua: 'lua',
  r: 'r',
  pl: 'perl',
  dart: 'dart',
  clj: 'clojure'
}

const NOTES_BLOCK_PATTERN = /<!--\s*linegap-notes\s*([\s\S]*?)-->\s*$/

function extensionOf(path: string): string {
  const name = path.replace(/\\/g, '/').split('/').pop() ?? path
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function detectDocument(path: string): DetectedDocument {
  const extension = extensionOf(path)

  if (MARKDOWN_EXTENSIONS.has(extension)) {
    return { kind: 'markdown' }
  }

  if (TEXT_EXTENSIONS.has(extension)) {
    return { kind: 'text' }
  }

  const language = CODE_LANGUAGES[extension]
  if (language) {
    return { kind: 'code', language }
  }

  return { kind: 'text' }
}

export function isMarkdownDocument(path: string): boolean {
  return detectDocument(path).kind === 'markdown'
}

export function isTextDocument(path: string): boolean {
  return detectDocument(path).kind === 'text'
}

export function isCodeDocument(path: string): boolean {
  return detectDocument(path).kind === 'code'
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function normalizeNote(value: unknown): DocumentNote | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>

  const id = stringValue(raw.id)
  const quote = stringValue(raw.quote)
  const note = stringValue(raw.note)
  if (!id || !quote || !note) return null

  const now = new Date().toISOString()
  return {
    id,
    quote,
    prefix: stringValue(raw.prefix) ?? '',
    suffix: stringValue(raw.suffix) ?? '',
    note,
    createdAt: stringValue(raw.createdAt) ?? now,
    updatedAt: stringValue(raw.updatedAt) ?? now
  }
}

export function parseNotesBlock(content: string): NotesParseResult {
  const match = NOTES_BLOCK_PATTERN.exec(content)
  if (!match) {
    return { body: content, notes: [], hasBlock: false, rawBlock: null }
  }

  const blockStart = match.index
  const rawBlock = match[0].trimEnd()
  let body = content.slice(0, blockStart)
  body = body.replace(/\r?\n\r?\n$/, '').replace(/\r?\n$/, '')

  try {
    const parsed = JSON.parse(match[1].trim()) as unknown
    const rawNotes =
      parsed && typeof parsed === 'object' && Array.isArray((parsed as { notes?: unknown }).notes)
        ? (parsed as { notes: unknown[] }).notes
        : []

    const notes = rawNotes
      .map(normalizeNote)
      .filter((note): note is DocumentNote => note !== null)

    return { body, notes, hasBlock: true, rawBlock }
  } catch (error) {
    return {
      body,
      notes: [],
      hasBlock: true,
      rawBlock,
      parseError: error instanceof Error ? error.message : String(error)
    }
  }
}

export function serializeNotesBlock(
  body: string,
  notes: DocumentNote[],
  rawBlock?: string | null
): string {
  if (notes.length === 0) {
    if (!rawBlock) return body
    const trimmed = body.replace(/\s+$/, '')
    return `${trimmed}${trimmed ? '\n\n' : ''}${rawBlock}\n`
  }

  const json = JSON.stringify({ version: 1, notes }, null, 2)
  const trimmed = body.replace(/\s+$/, '')
  return `${trimmed}${trimmed ? '\n\n' : ''}<!-- linegap-notes\n${json}\n-->\n`
}
