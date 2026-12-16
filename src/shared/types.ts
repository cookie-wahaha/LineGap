import type { DocumentKind, DocumentNote } from './document'

export type Encoding =
  | 'utf8'
  | 'utf8bom'
  | 'gb18030'
  | 'utf16le'
  | 'utf16be'
  | 'utf32le'
  | 'utf32be'

export type Eol = '\r\n' | '\n'

export interface DecodedFile {
  content: string
  encoding: Encoding
  eol: Eol
  readOnly: boolean
  readOnlyReason?: string
}

export interface FileReadResult extends DecodedFile {
  path: string
  name: string
  mtimeMs: number
}

export type SaveReason = 'auto' | 'manual' | 'close' | 'format' | 'saveAs'

export interface SaveFileRequest {
  path: string
  content: string
  encoding: Encoding
  eol: Eol
  expectedMtimeMs: number
  allowRecreate?: boolean
  reason?: SaveReason
}

export interface SaveFileResult {
  mtimeMs: number
  historyId?: string
}

export interface SaveAsRequest {
  content: string
  encoding: Encoding
  eol: Eol
  suggestedName: string
  kind: DocumentKind
  defaultDir: string | null
  reason?: SaveReason
}

export interface SaveAsResult {
  path: string
  name: string
  mtimeMs: number
  historyId?: string
}

export interface DraftRecord {
  key: string
  path: string | null
  name: string
  kind: DocumentKind
  language?: string
  content: string
  notes: DocumentNote[]
  encoding: Encoding
  eol: Eol
  baseMtime: number
  mode: 'view' | 'edit'
  updatedAt: string
}

export interface HistoryVersionMeta {
  id: string
  savedAt: string
  size: number
  reason?: SaveReason
}

export interface RecordHistoryRequest {
  path: string
  content: string
  encoding: Encoding
  eol: Eol
  reason?: SaveReason
}

export interface HistoryVersion extends HistoryVersionMeta {
  path: string
  content: string
  encoding: Encoding
  eol: Eol
}

export type FileErrorCode =
  | 'conflict'
  | 'missing'
  | 'readonly'
  | 'unsupported'
  | 'roundtrip'
  | 'io'
  | 'notfound'
  | 'invalid'

export interface ApiError {
  code: FileErrorCode | 'unknown'
  message: string
  currentMtimeMs?: number
}

export interface FileChangeEvent {
  path: string
  mtimeMs: number
  event: 'change' | 'unlink'
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError }

export interface AppInfo {
  version: string
  isDev: boolean
}

export type FontFamilySetting = 'theme' | 'system' | 'serif' | 'kai'

export type NoteFastenerStyle = 'tape' | 'pin' | 'clip' | 'none'

export interface WindowBounds {
  width: number
  height: number
  x: number | null
  y: number | null
  maximized: boolean
}

export interface SessionState {
  tabs: string[]
  active: string | null
}

export interface LaunchIntent {
  kind: 'markdown' | 'text'
  dir: string | null
}

export interface AppSettings {
  theme: string
  fontSize: number
  contentWidth: number
  fontFamily: FontFamilySetting
  splitRatio: number
  restoreSession: boolean
  autoSave: boolean
  noteHighlightColor: string
  noteTapeColor: string
  notePaperColor: string
  noteFastenerStyle: NoteFastenerStyle
  lastSaveDir: string | null
  recent: string[]
  lastSession: SessionState
  window: WindowBounds
}

export interface ThemeMeta {
  id: string
  name: string
  author?: string
  version?: string
  dark: boolean
  description?: string
  fontFamily?: string
  background?: string
  swatch?: [string, string, string]
  source: 'builtin' | 'user'
  css: string
}

export interface LineGapApi {
  files: {
    openDialog(): Promise<ApiResult<string[]>>
    read(path: string): Promise<ApiResult<FileReadResult>>
    save(request: SaveFileRequest): Promise<ApiResult<SaveFileResult>>
    saveAs(request: SaveAsRequest): Promise<ApiResult<SaveAsResult | null>>
    openExternal(url: string): Promise<ApiResult<null>>
    openSystem(path: string): Promise<ApiResult<null>>
    showInFolder(path: string): Promise<ApiResult<null>>
    watch(path: string): Promise<void>
    unwatch(path: string): Promise<void>
    onChanged(callback: (event: FileChangeEvent) => void): () => void
    getPathForFile(file: File): string
  }
  drafts: {
    list(): Promise<ApiResult<DraftRecord[]>>
    save(draft: DraftRecord): Promise<ApiResult<null>>
    remove(key: string): Promise<ApiResult<null>>
  }
  history: {
    list(path: string): Promise<ApiResult<HistoryVersionMeta[]>>
    get(path: string, id: string): Promise<ApiResult<HistoryVersion | null>>
    record(request: RecordHistoryRequest): Promise<ApiResult<string | null>>
  }
  app: {
    getInfo(): Promise<AppInfo>
    getInitialFiles(): Promise<string[]>
    getLaunchIntent(): Promise<LaunchIntent | null>
    onOpenFiles(callback: (paths: string[]) => void): () => void
    onNewNote(callback: (intent: LaunchIntent) => void): () => void
    onRequestClose(callback: () => void): () => void
    confirmClose(): Promise<void>
    openDefaultAppsSettings(): Promise<void>
    refreshIntegration(): Promise<ApiResult<null>>
  }
  window: {
    setTheme(dark: boolean): Promise<void>
    toggleFullscreen(): Promise<void>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  themes: {
    list(): Promise<ApiResult<ThemeMeta[]>>
    importDir(): Promise<ApiResult<ThemeMeta | null>>
    importCss(): Promise<ApiResult<ThemeMeta | null>>
    openFolder(): Promise<void>
    reload(): Promise<ApiResult<ThemeMeta[]>>
  }
}
