import chokidar, { type FSWatcher } from 'chokidar'
import { promises as fs } from 'node:fs'
import type { FileChangeEvent } from '@shared/types'

export interface FileWatcher {
  watch(path: string): void
  unwatch(path: string): void
  close(): void
}

export function createFileWatcher(onChange: (event: FileChangeEvent) => void): FileWatcher {
  const watchers = new Map<string, FSWatcher>()

  async function emit(path: string, event: 'change' | 'unlink'): Promise<void> {
    let mtimeMs = 0
    let kind = event

    if (kind === 'change') {
      try {
        mtimeMs = (await fs.stat(path)).mtimeMs
      } catch {
        kind = 'unlink'
      }
    }

    onChange({ path, mtimeMs, event: kind })
  }

  function watch(path: string): void {
    if (watchers.has(path)) return

    const watcher = chokidar.watch(path, {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 180,
        pollInterval: 60
      }
    })

    watcher.on('change', () => {
      void emit(path, 'change')
    })
    watcher.on('unlink', () => {
      void emit(path, 'unlink')
    })
    watcher.on('error', () => {
      void emit(path, 'unlink')
    })

    watchers.set(path, watcher)
  }

  function unwatch(path: string): void {
    const watcher = watchers.get(path)
    if (!watcher) return
    void watcher.close()
    watchers.delete(path)
  }

  function close(): void {
    for (const watcher of watchers.values()) {
      void watcher.close()
    }
    watchers.clear()
  }

  return { watch, unwatch, close }
}
