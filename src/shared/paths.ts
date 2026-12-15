export type LinkKind = 'anchor' | 'external' | 'markdown' | 'local' | 'invalid'

export interface ClassifiedHref {
  kind: LinkKind
  absolutePath?: string
  hash?: string
  url?: string
}

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'mkd'])

function normalizePath(input: string): string {
  const replaced = input.replace(/\//g, '\\')
  if (replaced.startsWith('\\\\')) {
    return '\\\\' + replaced.slice(2).replace(/\\+/g, '\\')
  }
  return replaced.replace(/\\+/g, '\\')
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function collapseAbsolute(input: string): string {
  const normalized = normalizePath(input)
  const isUnc = normalized.startsWith('\\\\')
  const drive = isUnc ? '' : (/^([a-zA-Z]:)/.exec(normalized)?.[1] ?? '')
  const rest = isUnc
    ? normalized.slice(2)
    : normalized.slice(drive.length).replace(/^\\+/, '')
  const stack: string[] = []

  for (const segment of rest.split('\\')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      stack.pop()
      continue
    }
    stack.push(segment)
  }

  if (isUnc) return `\\\\${stack.join('\\')}`
  if (drive) return `${drive}\\${stack.join('\\')}`
  return stack.join('\\')
}

export function joinPath(baseDir: string, relativePath: string): string {
  const normalizedRelative = normalizePath(relativePath)

  if (/^[a-zA-Z]:\\/.test(normalizedRelative) || normalizedRelative.startsWith('\\\\')) {
    return collapseAbsolute(normalizedRelative)
  }

  return collapseAbsolute(
    `${normalizePath(baseDir).replace(/\\+$/, '')}\\${normalizedRelative.replace(/^\\+/, '')}`
  )
}

export function fileName(path: string): string {
  const normalized = normalizePath(path).replace(/\\+$/, '')
  const index = normalized.lastIndexOf('\\')
  return index >= 0 ? normalized.slice(index + 1) : normalized
}

export function dirName(path: string): string {
  const normalized = normalizePath(path).replace(/\\+$/, '')
  const index = normalized.lastIndexOf('\\')

  if (index < 0) return ''
  const dir = normalized.slice(0, index)
  return /^[a-zA-Z]:$/.test(dir) ? `${dir}\\` : dir || '\\'
}

export function isMarkdownPath(path: string): boolean {
  const name = fileName(path)
  const dot = name.lastIndexOf('.')
  if (dot < 0) return false
  return MARKDOWN_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

function splitHash(href: string): { pathPart: string; hash: string } {
  const hashIndex = href.indexOf('#')
  const hash = hashIndex >= 0 ? safeDecode(href.slice(hashIndex + 1)) : ''
  let pathPart = hashIndex >= 0 ? href.slice(0, hashIndex) : href
  const queryIndex = pathPart.indexOf('?')
  if (queryIndex >= 0) pathPart = pathPart.slice(0, queryIndex)
  return { pathPart, hash }
}

function resolveHrefPath(docPath: string, hrefPath: string): string | null {
  const decoded = safeDecode(hrefPath).trim()
  if (!decoded) return null

  const normalized = normalizePath(decoded)

  if (/^[a-zA-Z]:\\/.test(normalized) || normalized.startsWith('\\\\')) {
    return collapseAbsolute(normalized)
  }

  if (normalized.startsWith('\\')) {
    const drive = /^([a-zA-Z]:)/.exec(normalizePath(docPath))?.[1]
    if (!drive) return null
    return collapseAbsolute(`${drive}\\${normalized.replace(/^\\+/, '')}`)
  }

  return joinPath(dirName(docPath), normalized)
}

export function classifyHref(docPath: string, href: string): ClassifiedHref {
  const raw = href.trim()
  if (!raw) return { kind: 'invalid' }

  if (raw.startsWith('#')) {
    return { kind: 'anchor', hash: safeDecode(raw.slice(1)) }
  }

  if (/^https?:\/\//i.test(raw) || /^mailto:/i.test(raw) || /^tel:/i.test(raw)) {
    return { kind: 'external', url: raw }
  }

  if (raw.startsWith('//')) {
    return { kind: 'external', url: `https:${raw}` }
  }

  if (/^[a-zA-Z]:[\\/]/.test(raw)) {
    const { hash } = splitHash(raw)
    const absolutePath = resolveHrefPath(docPath, raw)
    if (!absolutePath) return { kind: 'invalid' }
    return {
      kind: isMarkdownPath(absolutePath) ? 'markdown' : 'local',
      absolutePath,
      hash
    }
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return { kind: 'invalid' }
  }

  const { pathPart, hash } = splitHash(raw)
  if (!pathPart) {
    return hash ? { kind: 'anchor', hash } : { kind: 'invalid' }
  }

  const absolutePath = resolveHrefPath(docPath, pathPart)
  if (!absolutePath) return { kind: 'invalid' }

  return {
    kind: isMarkdownPath(absolutePath) ? 'markdown' : 'local',
    absolutePath,
    hash
  }
}

export function resolveLocalTarget(
  docPath: string,
  href: string
): { absolutePath: string; hash: string } | null {
  const classified = classifyHref(docPath, href)
  if (classified.kind !== 'markdown' && classified.kind !== 'local') return null
  if (!classified.absolutePath) return null
  return { absolutePath: classified.absolutePath, hash: classified.hash ?? '' }
}

export function isAllowedExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)
  } catch {
    return false
  }
}

export function toAssetUrl(absolutePath: string): string {
  return `mdasset://local/?p=${encodeURIComponent(normalizePath(absolutePath))}`
}

export function fromAssetUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'mdasset:' || parsed.hostname !== 'local') return null
    const path = parsed.searchParams.get('p')
    return path ? path : null
  } catch {
    return null
  }
}
