import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ApiResult,
  AppInfo,
  AppSettings,
  DraftRecord,
  FileChangeEvent,
  FileReadResult,
  HistoryVersion,
  HistoryVersionMeta,
  LaunchIntent,
  LineGapApi,
  RecordHistoryRequest,
  SaveAsRequest,
  SaveAsResult,
  SaveFileRequest,
  SaveFileResult,
  ThemeMeta
} from '@shared/types'

const api: LineGapApi = {
  app: {
    getInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:get-info'),
    getInitialFiles: (): Promise<string[]> => ipcRenderer.invoke('app:get-initial-files'),
    getLaunchIntent: (): Promise<LaunchIntent | null> =>
      ipcRenderer.invoke('app:get-launch-intent'),
    onOpenFiles: (callback: (paths: string[]) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, paths: string[]): void => {
        callback(paths)
      }
      ipcRenderer.on('app:open-files', listener)
      return () => ipcRenderer.removeListener('app:open-files', listener)
    },
    onNewNote: (callback: (intent: LaunchIntent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, intent: LaunchIntent): void => {
        callback(intent)
      }
      ipcRenderer.on('app:new-note', listener)
      return () => ipcRenderer.removeListener('app:new-note', listener)
    },
    onRequestClose: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('app:request-close', listener)
      return () => ipcRenderer.removeListener('app:request-close', listener)
    },
    confirmClose: (): Promise<void> => ipcRenderer.invoke('app:confirm-close'),
    openDefaultAppsSettings: (): Promise<void> =>
      ipcRenderer.invoke('app:open-default-apps-settings'),
    refreshIntegration: (): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('app:refresh-integration')
  },
  files: {
    openDialog: (): Promise<ApiResult<string[]>> => ipcRenderer.invoke('files:open-dialog'),
    read: (path: string): Promise<ApiResult<FileReadResult>> =>
      ipcRenderer.invoke('files:read', path),
    save: (request: SaveFileRequest): Promise<ApiResult<SaveFileResult>> =>
      ipcRenderer.invoke('files:save', request),
    saveAs: (request: SaveAsRequest): Promise<ApiResult<SaveAsResult | null>> =>
      ipcRenderer.invoke('files:save-as', request),
    openExternal: (url: string): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('files:open-external', url),
    openSystem: (path: string): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('files:open-system', path),
    showInFolder: (path: string): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('files:show-in-folder', path),
    watch: (path: string): Promise<void> => ipcRenderer.invoke('files:watch', path),
    unwatch: (path: string): Promise<void> => ipcRenderer.invoke('files:unwatch', path),
    onChanged: (callback: (event: FileChangeEvent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, change: FileChangeEvent): void => {
        callback(change)
      }
      ipcRenderer.on('files:changed', listener)
      return () => ipcRenderer.removeListener('files:changed', listener)
    },
    getPathForFile: (file: File): string => webUtils.getPathForFile(file)
  },
  drafts: {
    list: (): Promise<ApiResult<DraftRecord[]>> => ipcRenderer.invoke('drafts:list'),
    save: (draft: DraftRecord): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('drafts:save', draft),
    remove: (key: string): Promise<ApiResult<null>> =>
      ipcRenderer.invoke('drafts:remove', key)
  },
  history: {
    list: (path: string): Promise<ApiResult<HistoryVersionMeta[]>> =>
      ipcRenderer.invoke('history:list', path),
    get: (path: string, id: string): Promise<ApiResult<HistoryVersion | null>> =>
      ipcRenderer.invoke('history:get', path, id),
    record: (request: RecordHistoryRequest): Promise<ApiResult<string | null>> =>
      ipcRenderer.invoke('history:record', request)
  },
  window: {
    setTheme: (dark: boolean): Promise<void> => ipcRenderer.invoke('window:set-theme', dark),
    toggleFullscreen: (): Promise<void> => ipcRenderer.invoke('window:toggle-fullscreen')
  },
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<AppSettings>): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:set', patch)
  },
  themes: {
    list: (): Promise<ApiResult<ThemeMeta[]>> => ipcRenderer.invoke('themes:list'),
    importDir: (): Promise<ApiResult<ThemeMeta | null>> => ipcRenderer.invoke('themes:import-dir'),
    importCss: (): Promise<ApiResult<ThemeMeta | null>> => ipcRenderer.invoke('themes:import-css'),
    openFolder: (): Promise<void> => ipcRenderer.invoke('themes:open-folder'),
    reload: (): Promise<ApiResult<ThemeMeta[]>> => ipcRenderer.invoke('themes:reload')
  }
}

contextBridge.exposeInMainWorld('api', api)
