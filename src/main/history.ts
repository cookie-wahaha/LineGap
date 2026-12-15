import { promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type {
  Encoding,
  Eol,
  HistoryVersion,
  HistoryVersionMeta,
  SaveReason
} from '@shared/types'

interface HistoryRecord extends HistoryVersion {
  size: number
}

export interface HistoryStore {
  record(args: {
    path: string
    content: string
    encoding: Encoding
    eol: Eol
    reason: SaveReason
    now?: Date
  }): Promise<string | null>
  list(path: string): Promise<HistoryVersionMeta[]>
  get(path: string, id: string): Promise<HistoryVersion | null>
}

const MAX_VERSIONS = 20
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const AUTO_MIN_INTERVAL_MS = 5 * 60 * 1000

function pathKey(path: string): string {
  return createHash('sha1').update(path.replace(/\//g, '\\').toLowerCase()).digest('hex')
}

function safeVersionId(id: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(id)
}

export function createHistoryStore(dir: string): HistoryStore {
  async function readRecords(folder: string): Promise<HistoryRecord[]> {
    let names: string[] = []
    try {
      names = await fs.readdir(folder)
    } catch {
      return []
    }

    const records: HistoryRecord[] = []
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      try {
        const raw = await fs.readFile(join(folder, name), 'utf8')
        const record = JSON.parse(raw) as HistoryRecord
        if (
          record &&
          typeof record.id === 'string' &&
          typeof record.savedAt === 'string' &&
          typeof record.content === 'string'
        ) {
          records.push(record)
        }
      } catch {
        // 坏快照跳过
      }
    }

    return records.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  }

  async function prune(folder: string, now: Date): Promise<void> {
    const records = await readRecords(folder)
    const cutoff = now.getTime() - MAX_AGE_MS

    for (let index = 0; index < records.length; index += 1) {
      const record = records[index]
      const expired = new Date(record.savedAt).getTime() < cutoff
      if (index >= MAX_VERSIONS || expired) {
        await fs.rm(join(folder, `${record.id}.json`), { force: true }).catch(() => undefined)
      }
    }
  }

  async function record(args: {
    path: string
    content: string
    encoding: Encoding
    eol: Eol
    reason: SaveReason
    now?: Date
  }): Promise<string | null> {
    const now = args.now ?? new Date()
    const folder = join(dir, pathKey(args.path))
    await fs.mkdir(folder, { recursive: true })

    const records = await readRecords(folder)
    const latest = records[0]

    if (latest && latest.content === args.content && latest.encoding === args.encoding) {
      return null
    }

    if (args.reason === 'auto' && latest) {
      const elapsed = now.getTime() - new Date(latest.savedAt).getTime()
      if (elapsed < AUTO_MIN_INTERVAL_MS) return null
    }

    const id = `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`
    const record: HistoryRecord = {
      id,
      path: args.path,
      savedAt: now.toISOString(),
      content: args.content,
      encoding: args.encoding,
      eol: args.eol,
      reason: args.reason,
      size: Buffer.byteLength(args.content, 'utf8')
    }

    await fs.writeFile(join(folder, `${id}.json`), `${JSON.stringify(record)}\n`, 'utf8')
    await prune(folder, now)
    return id
  }

  async function list(path: string): Promise<HistoryVersionMeta[]> {
    const records = await readRecords(join(dir, pathKey(path)))
    return records.map((record) => ({
      id: record.id,
      savedAt: record.savedAt,
      size: record.size,
      reason: record.reason
    }))
  }

  async function get(path: string, id: string): Promise<HistoryVersion | null> {
    if (!safeVersionId(id)) return null
    try {
      const raw = await fs.readFile(join(dir, pathKey(path), `${id}.json`), 'utf8')
      const record = JSON.parse(raw) as HistoryRecord
      if (!record || record.id !== id) return null
      return {
        id: record.id,
        path: record.path,
        savedAt: record.savedAt,
        content: record.content,
        encoding: record.encoding,
        eol: record.eol,
        reason: record.reason,
        size: record.size
      }
    } catch {
      return null
    }
  }

  return { record, list, get }
}
