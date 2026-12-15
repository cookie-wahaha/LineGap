import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * v0.1 的应用名是「墨阅 / MoYue」，v0.2 改名为「行隙 / LineGap」。
 * 首次启动新名字时，把旧 userData 中的设置和用户主题复制过来。
 */
export function migrateLegacyUserData(appDataDir: string, targetDir: string): boolean {
  const legacyDir = join(appDataDir, 'MoYue')
  const legacySettings = join(legacyDir, 'settings.json')

  if (existsSync(join(targetDir, 'settings.json')) || !existsSync(legacySettings)) {
    return false
  }

  mkdirSync(targetDir, { recursive: true })

  try {
    cpSync(legacySettings, join(targetDir, 'settings.json'))
    const legacyThemes = join(legacyDir, 'themes')
    if (existsSync(legacyThemes)) {
      cpSync(legacyThemes, join(targetDir, 'themes'), { recursive: true })
    }
    return true
  } catch {
    return false
  }
}
