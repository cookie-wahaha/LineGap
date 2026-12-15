import { promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import type { DraftRecord } from '@shared/types'

let tempSequence = 0

function safeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120)
}

export interface DraftStore {
  list(): Promise<DraftRecord[]>
  save(draft: DraftRecord): Promise<void>
  remove(key: string): Promise<void>
}

function normalizeDraft(value: unknown): DraftRecord | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>

  if (typeof raw.key !== 'string' || typeof raw.content !== 'string' || typeof raw.name !== 'string') {
    return null
  }

  const kind = raw.kind === 'markdown' || raw.kind === 'text' || raw.kind === 'code' ? raw.kind : 'text'
  const encoding =
    raw.encoding === 'utf8bom' ||
    raw.encoding === 'gb18030' ||
    raw.encoding === 'utf16le' ||
    raw.encoding === 'utf16be' ||
    raw.encoding === 'utf32le' ||
    raw.encoding === 'utf32be'
      ? raw.encoding
      : 'utf8'
  const eol = raw.eol === '\n' ? '\n' : '\r\n'
  const notes = Array.isArray(raw.notes)
    ? raw.notes.filter(
        (note) =>
          note &&
          typeof note === 'object' &&
          typeof (note as Record<string, unknown>).id === 'string' &&
          typeof (note as Record<string, unknown>).quote === 'string' &&
          typeof (note as Record<string, unknown>).note === 'string'
      )
    : []

  return {
    key: raw.key,
    path: typeof raw.path === 'string' && raw.path ? raw.path : null,
    name: raw.name,
    kind,
    language: typeof raw.language === 'string' ? raw.language : undefined,
    content: raw.content,
    notes: notes as DraftRecord['notes'],
    encoding,
    eol,
    baseMtime: typeof raw.baseMtime === 'number' && Number.isFinite(raw.baseMtime) ? raw.baseMtime : 0,
    mode: raw.mode === 'view' ? 'view' : 'edit',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString()
  }
}

export function createDraftStore(dir: string): DraftStore {
  async function list(): Promise<DraftRecord[]> {
    await fs.mkdir(dir, { recursive: true }).catch(() => undefined)

    let names: string[] = []
    try {
      names = await fs.readdir(dir)
    } catch {
      return []
    }

    const drafts: DraftRecord[] = []
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      try {
        const raw = await fs.readFile(join(dir, name), 'utf8')
        const draft = JSON.parse(raw) as DraftRecord
        if (
          draft &&
          typeof draft.key === 'string' &&
          typeof draft.content === 'string' &&
          typeof draft.name === 'string'
        ) {
          drafts.push(draft)
        }
      } catch {
        // 坏草稿不影响启动
      }
    }

    return drafts.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  }

  async function save(draft: DraftRecord): Promise<void> {
    await fs.mkdir(dir, { recursive: true })
    const key = safeKey(draft.key)
    const target = join(dir, `${key}.json`)
    const temp = join(
      dir,
      `.${basename(target)}.${process.pid}.${Date.now()}.${tempSequence++}.tmp`
    )

    try {
      await fs.writeFile(temp, `${JSON.stringify({ ...draft, key }, null, 2)}\n`, 'utf8')
      await fs.rename(temp, target)
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => undefined)
      throw error
    }
  }

  async function remove(key: string): Promise<void> {
    await fs.rm(join(dir, `${safeKey(key)}.json`), { force: true })
  }

  return { list, save, remove }
}
