import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type {
  AppSettings,
  FontFamilySetting,
  NoteFastenerStyle,
  SessionState,
  WindowBounds
} from '@shared/types'

export { DEFAULT_SETTINGS } from '@shared/defaults'

export interface SettingsStore {
  get(): AppSettings
  set(patch: Partial<AppSettings>): AppSettings
  flush(): void
}

const FONT_FAMILIES: FontFamilySetting[] = ['theme', 'system', 'serif', 'kai']
const FASTENER_STYLES: NoteFastenerStyle[] = ['tape', 'pin', 'clip', 'none']

function normalizeHexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback
}

function cloneDefaults(): AppSettings {
  return structuredClone(DEFAULT_SETTINGS)
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0)
}

function normalizeWindow(value: unknown): WindowBounds {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    width: Math.round(clampNumber(raw.width, 720, 7680, DEFAULT_SETTINGS.window.width)),
    height: Math.round(clampNumber(raw.height, 520, 4320, DEFAULT_SETTINGS.window.height)),
    x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? Math.round(raw.x) : null,
    y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? Math.round(raw.y) : null,
    maximized: raw.maximized === true
  }
}

function normalizeSession(value: unknown): SessionState {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    tabs: stringArray(raw.tabs),
    active: typeof raw.active === 'string' && raw.active ? raw.active : null
  }
}

export function normalizeSettings(value: unknown): AppSettings {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

  return {
    theme: typeof raw.theme === 'string' && raw.theme.trim() ? raw.theme.trim() : 'classic',
    fontSize: Math.round(clampNumber(raw.fontSize, 13, 22, DEFAULT_SETTINGS.fontSize)),
    contentWidth: Math.round(
      clampNumber(raw.contentWidth, 640, 1200, DEFAULT_SETTINGS.contentWidth)
    ),
    fontFamily: FONT_FAMILIES.includes(raw.fontFamily as FontFamilySetting)
      ? (raw.fontFamily as FontFamilySetting)
      : 'theme',
    splitRatio: clampNumber(raw.splitRatio, 0.2, 0.8, DEFAULT_SETTINGS.splitRatio),
    restoreSession:
      typeof raw.restoreSession === 'boolean'
        ? raw.restoreSession
        : DEFAULT_SETTINGS.restoreSession,
    autoSave: typeof raw.autoSave === 'boolean' ? raw.autoSave : DEFAULT_SETTINGS.autoSave,
    noteHighlightColor: normalizeHexColor(
      raw.noteHighlightColor,
      DEFAULT_SETTINGS.noteHighlightColor
    ),
    noteTapeColor: normalizeHexColor(raw.noteTapeColor, DEFAULT_SETTINGS.noteTapeColor),
    notePaperColor: normalizeHexColor(raw.notePaperColor, DEFAULT_SETTINGS.notePaperColor),
    noteFastenerStyle: FASTENER_STYLES.includes(raw.noteFastenerStyle as NoteFastenerStyle)
      ? (raw.noteFastenerStyle as NoteFastenerStyle)
      : DEFAULT_SETTINGS.noteFastenerStyle,
    lastSaveDir: typeof raw.lastSaveDir === 'string' && raw.lastSaveDir ? raw.lastSaveDir : null,
    recent: stringArray(raw.recent).slice(0, 12),
    lastSession: normalizeSession(raw.lastSession),
    window: normalizeWindow(raw.window)
  }
}

export function createSettingsStore(filePath: string): SettingsStore {
  let current = loadSettings()

  function loadSettings(): AppSettings {
    try {
      const raw = readFileSync(filePath, 'utf8')
      return normalizeSettings(JSON.parse(raw) as unknown)
    } catch {
      return cloneDefaults()
    }
  }

  function persist(): void {
    mkdirSync(dirname(filePath), { recursive: true })
    const tempFile = join(dirname(filePath), `.settings.${process.pid}.${Date.now()}.tmp`)

    try {
      writeFileSync(tempFile, `${JSON.stringify(current, null, 2)}\n`, 'utf8')
      renameSync(tempFile, filePath)
    } catch (error) {
      rmSync(tempFile, { force: true })
      throw error
    }
  }

  function flush(): void {
    try {
      persist()
    } catch (error) {
      console.error('保存设置失败', error)
    }
  }

  function get(): AppSettings {
    return structuredClone(current)
  }

  function set(patch: Partial<AppSettings>): AppSettings {
    current = normalizeSettings({
      ...current,
      ...patch,
      window: {
        ...current.window,
        ...(patch.window ?? {})
      }
    })
    flush()
    return get()
  }

  return { get, set, flush }
}
