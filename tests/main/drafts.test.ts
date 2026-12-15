import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DraftRecord } from '@shared/types'
import { createDraftStore } from '../../src/main/drafts'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-drafts-'))
  tempDirs.push(dir)
  return dir
}

const draft: DraftRecord = {
  key: 'file-abc',
  path: 'C:\\docs\\a.md',
  name: 'a.md',
  kind: 'markdown',
  content: '# 草稿',
  notes: [],
  encoding: 'utf8',
  eol: '\r\n',
  baseMtime: 1,
  mode: 'edit',
  updatedAt: '2026-12-14T10:00:00.000Z'
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('draft store', () => {
  it('保存并列出草稿', async () => {
    const dir = await tempDir()
    const store = createDraftStore(dir)
    await store.save(draft)
    const drafts = await store.list()
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({ key: 'file-abc', content: '# 草稿' })
    expect(await readFile(join(dir, 'file-abc.json'), 'utf8')).toContain('"kind": "markdown"')
  })

  it('删除草稿', async () => {
    const dir = await tempDir()
    const store = createDraftStore(dir)
    await store.save(draft)
    await store.remove(draft.key)
    expect(await store.list()).toHaveLength(0)
  })

  it('忽略坏文件', async () => {
    const dir = await tempDir()
    const store = createDraftStore(dir)
    await store.save({ ...draft, key: 'good' })
    await store.save({ ...draft, key: 'bad' })
    const fs = await import('node:fs/promises')
    await fs.writeFile(join(dir, 'bad.json'), '{oops', 'utf8')
    const drafts = await store.list()
    expect(drafts.map((item) => item.key)).toEqual(['good'])
  })
})
