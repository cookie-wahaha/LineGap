import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FileChangeEvent } from '@shared/types'
import { createFileWatcher, type FileWatcher } from '../../src/main/watcher'

const tempDirs: string[] = []
const watchers: FileWatcher[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-watch-'))
  tempDirs.push(dir)
  return dir
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(predicate: () => boolean, timeout = 5000): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (predicate()) return true
    await delay(100)
  }
  return false
}

afterEach(async () => {
  for (const watcher of watchers.splice(0)) watcher.close()
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('file watcher', () => {
  it('监听文件修改', async () => {
    const dir = await tempDir()
    const file = join(dir, 'a.md')
    await writeFile(file, 'one', 'utf8')

    const events: FileChangeEvent[] = []
    const watcher = createFileWatcher((event) => events.push(event))
    watchers.push(watcher)

    watcher.watch(file)
    await delay(400)
    await writeFile(file, 'two', 'utf8')

    expect(await waitFor(() => events.some((event) => event.event === 'change'))).toBe(true)
    expect(events[0].path).toBe(file)
    expect(events[0].mtimeMs).toBeGreaterThan(0)
  })

  it('unwatch 后不再触发', async () => {
    const dir = await tempDir()
    const file = join(dir, 'b.md')
    await writeFile(file, 'one', 'utf8')

    const events: FileChangeEvent[] = []
    const watcher = createFileWatcher((event) => events.push(event))
    watchers.push(watcher)

    watcher.watch(file)
    await delay(400)
    watcher.unwatch(file)
    await delay(300)
    await writeFile(file, 'two', 'utf8')
    await delay(900)

    expect(events).toHaveLength(0)
  })

  it('监听文件删除', async () => {
    const dir = await tempDir()
    const file = join(dir, 'c.md')
    await writeFile(file, 'one', 'utf8')

    const events: FileChangeEvent[] = []
    const watcher = createFileWatcher((event) => events.push(event))
    watchers.push(watcher)

    watcher.watch(file)
    await delay(400)
    await unlink(file)

    expect(await waitFor(() => events.some((event) => event.event === 'unlink'))).toBe(true)
  })
})
