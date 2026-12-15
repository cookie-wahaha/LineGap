import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importThemeFromCss, importThemeFromDir, scanThemes } from '../../src/main/themes'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-theme-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface ThemeOptions {
  id?: string
  name?: string
  dark?: boolean
  css?: string
  meta?: string
}

async function writeTheme(dir: string, options: ThemeOptions = {}): Promise<void> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'theme.css'), options.css ?? '.markdown-body { color: red; }', 'utf8')
  const meta =
    options.meta ??
    JSON.stringify({
      id: options.id,
      name: options.name,
      dark: options.dark ?? false
    })
  await writeFile(join(dir, 'theme.json'), meta, 'utf8')
}

describe('scanThemes', () => {
  it('扫描内置与用户主题', async () => {
    const builtin = await tempDir()
    const user = await tempDir()
    await writeTheme(join(builtin, 'classic'), { id: 'classic', name: '经典' })
    await writeTheme(join(user, 'mine'), { id: 'mine', name: '我的主题', dark: true })

    const themes = await scanThemes({ builtinDir: builtin, userDir: user })
    expect(themes.map((theme) => theme.id)).toEqual(['classic', 'mine'])
    expect(themes[1].source).toBe('user')
    expect(themes[1].dark).toBe(true)
    expect(themes[0].css).toContain('.markdown-body')
  })

  it('用户同 id 覆盖内置主题', async () => {
    const builtin = await tempDir()
    const user = await tempDir()
    await writeTheme(join(builtin, 'classic'), { id: 'classic', name: '经典', css: 'builtin' })
    await writeTheme(join(user, 'classic'), { id: 'classic', name: '自定义经典', css: 'user' })

    const themes = await scanThemes({ builtinDir: builtin, userDir: user })
    expect(themes).toHaveLength(1)
    expect(themes[0]).toMatchObject({
      id: 'classic',
      name: '自定义经典',
      source: 'user',
      css: 'user'
    })
  })

  it('跳过缺 CSS 和坏 JSON 的主题', async () => {
    const builtin = await tempDir()
    const user = await tempDir()

    await mkdir(join(builtin, 'no-css'), { recursive: true })
    await writeFile(join(builtin, 'no-css', 'theme.json'), '{"id":"no-css"}')

    await writeTheme(join(builtin, 'bad-json'), { meta: '{oops' })
    await writeTheme(join(builtin, 'good'), { id: 'good', name: '正常' })

    const themes = await scanThemes({ builtinDir: builtin, userDir: user })
    expect(themes.map((theme) => theme.id)).toEqual(['good'])
  })

  it('保留可选元信息', async () => {
    const builtin = await tempDir()
    const user = await tempDir()
    await writeTheme(join(builtin, 'paper'), {
      meta: JSON.stringify({
        id: 'paper',
        name: '书页',
        dark: false,
        fontFamily: 'Georgia, serif',
        background: '#f7f2e8',
        swatch: ['#f7f2e8', '#3a332a', '#8a6d3b']
      })
    })

    const [theme] = await scanThemes({ builtinDir: builtin, userDir: user })
    expect(theme.fontFamily).toBe('Georgia, serif')
    expect(theme.background).toBe('#f7f2e8')
    expect(theme.swatch).toEqual(['#f7f2e8', '#3a332a', '#8a6d3b'])
  })
})

describe('importThemeFromDir', () => {
  it('导入主题目录，重名自动加后缀并改写 id', async () => {
    const source = await tempDir()
    const user = await tempDir()
    await writeTheme(join(source, 'mine'), { id: 'mine', name: '我的主题', css: 'body{}' })
    const sourceDir = join(source, 'mine')

    const first = await importThemeFromDir(sourceDir, user)
    const second = await importThemeFromDir(sourceDir, user)

    expect(first.id).toBe('mine')
    expect(second.id).toBe('mine-2')

    const secondMeta = JSON.parse(
      await readFile(join(user, 'mine-2', 'theme.json'), 'utf8')
    ) as { id: string }
    expect(secondMeta.id).toBe('mine-2')

    const themes = await scanThemes({ builtinDir: await tempDir(), userDir: user })
    expect(themes.map((theme) => theme.id)).toEqual(['mine', 'mine-2'])
  })

  it('拒绝没有 theme.css 的目录', async () => {
    const source = await tempDir()
    const user = await tempDir()
    const bad = join(source, 'bad')
    await mkdir(bad, { recursive: true })
    await writeFile(join(bad, 'theme.json'), '{"id":"bad"}')

    await expect(importThemeFromDir(bad, user)).rejects.toThrow()
  })
})

describe('importThemeFromCss', () => {
  it('导入单个 CSS 并生成元信息', async () => {
    const source = await tempDir()
    const user = await tempDir()
    const cssPath = join(source, 'My Theme.css')
    await writeFile(cssPath, '.markdown-body { color: blue; }', 'utf8')

    const theme = await importThemeFromCss(cssPath, user)
    expect(theme.id).toBe('my-theme')
    expect(theme.name).toBe('My Theme')
    expect(theme.source).toBe('user')
    expect(theme.dark).toBe(false)
    expect(theme.css).toContain('color: blue')

    const meta = JSON.parse(await readFile(join(user, 'my-theme', 'theme.json'), 'utf8')) as {
      id: string
      dark: boolean
    }
    expect(meta).toEqual(expect.objectContaining({ id: 'my-theme', dark: false }))

    const second = await importThemeFromCss(cssPath, user)
    expect(second.id).toBe('my-theme-2')
  })
})
