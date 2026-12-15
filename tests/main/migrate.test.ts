import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrateLegacyUserData } from '../../src/main/migrate'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-migrate-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('migrateLegacyUserData', () => {
  it('把旧设置和用户主题复制到新目录', async () => {
    const appData = await tempDir()
    const legacy = join(appData, 'MoYue')
    const target = join(appData, 'LineGap')
    await mkdir(join(legacy, 'themes', 'mine'), { recursive: true })
    await writeFile(join(legacy, 'settings.json'), '{"theme":"paper"}', 'utf8')
    await writeFile(join(legacy, 'themes', 'mine', 'theme.css'), 'body{}', 'utf8')

    expect(migrateLegacyUserData(appData, target)).toBe(true)
    expect(await readFile(join(target, 'settings.json'), 'utf8')).toContain('paper')
    expect(existsSync(join(target, 'themes', 'mine', 'theme.css'))).toBe(true)
  })

  it('新目录已有设置时跳过', async () => {
    const appData = await tempDir()
    const legacy = join(appData, 'MoYue')
    const target = join(appData, 'LineGap')
    await mkdir(legacy, { recursive: true })
    await mkdir(target, { recursive: true })
    await writeFile(join(legacy, 'settings.json'), '{}', 'utf8')
    await writeFile(join(target, 'settings.json'), '{"theme":"classic"}', 'utf8')

    expect(migrateLegacyUserData(appData, target)).toBe(false)
    expect(await readFile(join(target, 'settings.json'), 'utf8')).toContain('classic')
  })

  it('没有旧目录时不做事', async () => {
    const appData = await tempDir()
    expect(migrateLegacyUserData(appData, join(appData, 'LineGap'))).toBe(false)
  })
})
