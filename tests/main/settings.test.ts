import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSettingsStore, DEFAULT_SETTINGS } from '../../src/main/settings'

const tempDirs: string[] = []

async function tempFile(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-settings-'))
  tempDirs.push(dir)
  return join(dir, 'settings.json')
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('settings store', () => {
  it('文件不存在时返回默认值', async () => {
    const file = await tempFile()
    const store = createSettingsStore(file)
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
  })

  it('写入后新实例可读，其他字段保持不变', async () => {
    const file = await tempFile()
    const store = createSettingsStore(file)
    store.set({ fontSize: 18, theme: 'paper' })

    const reloaded = createSettingsStore(file).get()
    expect(reloaded.fontSize).toBe(18)
    expect(reloaded.theme).toBe('paper')
    expect(reloaded.contentWidth).toBe(DEFAULT_SETTINGS.contentWidth)
  })

  it('忽略未知字段', async () => {
    const file = await tempFile()
    await writeFile(file, JSON.stringify({ theme: 'paper', evil: true }), 'utf8')
    const settings = createSettingsStore(file).get() as unknown as Record<string, unknown>
    expect(settings.theme).toBe('paper')
    expect(settings.evil).toBeUndefined()
  })

  it('合并嵌套 window 设置', async () => {
    const file = await tempFile()
    const store = createSettingsStore(file)
    const original = store.get().window
    store.set({ window: { ...original, width: 1000 } })
    const settings = store.get()
    expect(settings.window.width).toBe(1000)
    expect(settings.window.height).toBe(original.height)
  })

  it('坏 JSON 回退默认值', async () => {
    const file = await tempFile()
    await writeFile(file, '{oops', 'utf8')
    expect(createSettingsStore(file).get()).toEqual(DEFAULT_SETTINGS)
  })

  it('非法数值被限制在安全范围内', async () => {
    const file = await tempFile()
    await writeFile(
      file,
      JSON.stringify({
        fontSize: 99,
        contentWidth: 100,
        splitRatio: 0.95,
        fontFamily: 'comic',
        recent: ['a', 'b'],
        lastSession: { tabs: ['a'], active: 'a' }
      }),
      'utf8'
    )
    const settings = createSettingsStore(file).get()
    expect(settings.fontSize).toBe(22)
    expect(settings.contentWidth).toBe(640)
    expect(settings.splitRatio).toBe(0.8)
    expect(settings.fontFamily).toBe('theme')
    expect(settings.recent).toEqual(['a', 'b'])
  })

  it('便签颜色和固定样式校验', async () => {
    const file = await tempFile()
    await writeFile(
      file,
      JSON.stringify({
        noteHighlightColor: '#FF8800',
        noteTapeColor: 'white',
        notePaperColor: '#12abEF',
        noteFastenerStyle: 'pin'
      }),
      'utf8'
    )
    const settings = createSettingsStore(file).get()
    expect(settings.noteHighlightColor).toBe('#ff8800')
    expect(settings.noteTapeColor).toBe(DEFAULT_SETTINGS.noteTapeColor)
    expect(settings.notePaperColor).toBe('#12abef')
    expect(settings.noteFastenerStyle).toBe('pin')

    const store = createSettingsStore(file)
    store.set({ noteFastenerStyle: 'magic' as never, noteHighlightColor: 'red' })
    expect(store.get().noteFastenerStyle).toBe('tape')
    expect(store.get().noteHighlightColor).toBe(DEFAULT_SETTINGS.noteHighlightColor)
  })

  it('设置文件是带缩进的 JSON', async () => {
    const file = await tempFile()
    createSettingsStore(file).set({ theme: 'github-dark' })
    const raw = await readFile(file, 'utf8')
    expect(raw).toContain('"theme": "github-dark"')
    expect(raw).toContain('\n')
  })
})
