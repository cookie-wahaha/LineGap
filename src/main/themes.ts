import { promises as fs } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { ThemeMeta } from '@shared/types'

export interface ThemeDirs {
  builtinDir: string
  userDir: string
}

interface ThemeJson {
  id?: unknown
  name?: unknown
  author?: unknown
  version?: unknown
  dark?: unknown
  description?: unknown
  fontFamily?: unknown
  background?: unknown
  swatch?: unknown
}

function sanitizeThemeId(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')

  return normalized || 'theme'
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function parseSwatch(value: unknown): [string, string, string] | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined
  if (!value.every((item) => typeof item === 'string' && item.trim())) return undefined
  return [value[0].trim(), value[1].trim(), value[2].trim()]
}

async function readFileOptional(path: string): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function loadThemeFromDir(
  dir: string,
  source: ThemeMeta['source'],
  fallbackId: string
): Promise<ThemeMeta | null> {
  let css: string
  try {
    css = (await fs.readFile(join(dir, 'theme.css'), 'utf8')).trim()
  } catch {
    return null
  }
  if (!css) return null

  const rawJson = await readFileOptional(join(dir, 'theme.json'))
  let json: ThemeJson = {}

  if (rawJson !== null) {
    try {
      const parsed = JSON.parse(rawJson) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
      json = parsed as ThemeJson
    } catch {
      return null
    }
  }

  const id = sanitizeThemeId(optionalString(json.id) ?? fallbackId)
  const name = optionalString(json.name) ?? id

  return {
    id,
    name,
    author: optionalString(json.author),
    version: optionalString(json.version),
    dark: json.dark === true,
    description: optionalString(json.description),
    fontFamily: optionalString(json.fontFamily),
    background: optionalString(json.background),
    swatch: parseSwatch(json.swatch),
    source,
    css
  }
}

async function readThemeDirectories(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

export async function scanThemes(dirs: ThemeDirs): Promise<ThemeMeta[]> {
  await fs.mkdir(dirs.userDir, { recursive: true }).catch(() => undefined)

  const themes = new Map<string, ThemeMeta>()

  for (const dir of await readThemeDirectories(dirs.builtinDir)) {
    const theme = await loadThemeFromDir(dir, 'builtin', basename(dir))
    if (theme) themes.set(theme.id, theme)
  }

  for (const dir of await readThemeDirectories(dirs.userDir)) {
    const theme = await loadThemeFromDir(dir, 'user', basename(dir))
    if (theme) themes.set(theme.id, theme)
  }

  return [...themes.values()].sort((a, b) => {
    if (a.source !== b.source) return a.source === 'builtin' ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN')
  })
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

async function uniqueThemeId(preferredId: string, userDir: string): Promise<string> {
  const base = sanitizeThemeId(preferredId)
  let candidate = base
  let index = 2

  while (await pathExists(join(userDir, candidate))) {
    candidate = `${base}-${index++}`
  }

  return candidate
}

async function writeThemeMeta(dir: string, meta: ThemeMeta): Promise<void> {
  const json = {
    id: meta.id,
    name: meta.name,
    ...(meta.author ? { author: meta.author } : {}),
    ...(meta.version ? { version: meta.version } : {}),
    dark: meta.dark,
    ...(meta.description ? { description: meta.description } : {}),
    ...(meta.fontFamily ? { fontFamily: meta.fontFamily } : {}),
    ...(meta.background ? { background: meta.background } : {}),
    ...(meta.swatch ? { swatch: meta.swatch } : {})
  }
  await fs.writeFile(join(dir, 'theme.json'), `${JSON.stringify(json, null, 2)}\n`, 'utf8')
}

export async function importThemeFromDir(sourceDir: string, userDir: string): Promise<ThemeMeta> {
  const loaded = await loadThemeFromDir(sourceDir, 'user', basename(sourceDir))
  if (!loaded) {
    throw new Error('主题无效：需要非空的 theme.css，theme.json 必须是合法 JSON')
  }

  await fs.mkdir(userDir, { recursive: true })
  const id = await uniqueThemeId(loaded.id, userDir)
  const targetDir = join(userDir, id)

  await fs.cp(sourceDir, targetDir, { recursive: true })
  const theme: ThemeMeta = { ...loaded, id, source: 'user' }
  await writeThemeMeta(targetDir, theme)
  return theme
}

export async function importThemeFromCss(cssPath: string, userDir: string): Promise<ThemeMeta> {
  const css = (await fs.readFile(cssPath, 'utf8')).trim()
  if (!css) throw new Error('CSS 文件为空')

  const baseName = basename(cssPath, extname(cssPath)).trim() || 'theme'
  const preferredId = sanitizeThemeId(baseName)

  await fs.mkdir(userDir, { recursive: true })
  const id = await uniqueThemeId(preferredId, userDir)
  const targetDir = join(userDir, id)
  await fs.mkdir(targetDir, { recursive: true })

  const theme: ThemeMeta = {
    id,
    name: baseName,
    dark: false,
    source: 'user',
    css
  }

  await fs.writeFile(join(targetDir, 'theme.css'), `${css}\n`, 'utf8')
  await writeThemeMeta(targetDir, theme)
  return theme
}
