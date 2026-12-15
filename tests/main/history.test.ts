import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHistoryStore } from '../../src/main/history'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-history-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('history store', () => {
  it('记录、列出和读取版本', async () => {
    const dir = await tempDir()
    const store = createHistoryStore(dir)
    const file = 'C:\\docs\\a.md'
    const id = await store.record({
      path: file,
      content: '版本一',
      encoding: 'utf8',
      eol: '\n',
      reason: 'manual'
    })

    expect(id).toBeTruthy()
    const list = await store.list(file)
    expect(list).toHaveLength(1)
    expect(list[0].size).toBeGreaterThan(0)
    const version = await store.get(file, list[0].id)
    expect(version?.content).toBe('版本一')
  })

  it('相同内容不重复记录', async () => {
    const dir = await tempDir()
    const store = createHistoryStore(dir)
    const args = {
      path: 'C:\\docs\\a.md',
      content: '同',
      encoding: 'utf8' as const,
      eol: '\n' as const,
      reason: 'manual' as const
    }
    await store.record(args)
    expect(await store.record(args)).toBeNull()
    expect(await store.list(args.path)).toHaveLength(1)
  })

  it('自动保存 5 分钟内只记一次', async () => {
    const dir = await tempDir()
    const store = createHistoryStore(dir)
    const now = new Date('2026-12-14T10:00:00Z')
    await store.record({
      path: 'C:\\docs\\a.md',
      content: '一',
      encoding: 'utf8',
      eol: '\n',
      reason: 'auto',
      now
    })
    expect(
      await store.record({
        path: 'C:\\docs\\a.md',
        content: '二',
        encoding: 'utf8',
        eol: '\n',
        reason: 'auto',
        now: new Date('2026-12-14T10:01:00Z')
      })
    ).toBeNull()
    expect(
      await store.record({
        path: 'C:\\docs\\a.md',
        content: '三',
        encoding: 'utf8',
        eol: '\n',
        reason: 'auto',
        now: new Date('2026-12-14T10:06:00Z')
      })
    ).toBeTruthy()
  })

  it('拒绝路径外的版本 id', async () => {
    const dir = await tempDir()
    const store = createHistoryStore(dir)
    expect(await store.get('C:\\a.md', '..\\..\\x')).toBeNull()
  })
})
