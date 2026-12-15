import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { promises as fs, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { isAllowedExternalUrl } from '@shared/paths'
import type {
  ApiError,
  ApiResult,
  AppSettings,
  DraftRecord,
  FileReadResult,
  HistoryVersion,
  HistoryVersionMeta,
  LaunchIntent,
  RecordHistoryRequest,
  SaveAsRequest,
  SaveAsResult,
  SaveFileRequest,
  SaveFileResult,
  ThemeMeta
} from '@shared/types'
import type { DraftStore } from './drafts'
import { registerShellMenus } from './shell-integration'
import { FileOperationError, readMarkdownFile, saveMarkdownFile } from './files'
import type { HistoryStore } from './history'
import type { SettingsStore } from './settings'
import { importThemeFromCss, importThemeFromDir, scanThemes, type ThemeDirs } from './themes'
import type { FileWatcher } from './watcher'

interface IpcOptions {
  initialFiles: string[]
  launchIntent: LaunchIntent | null
  getMainWindow: () => BrowserWindow | null
  confirmClose: () => void
  settings: SettingsStore
  themeDirs: ThemeDirs
  fileWatcher: FileWatcher
  draftStore: DraftStore
  historyStore: HistoryStore
}

const openedPaths = new Set<string>()

function toApiError(error: unknown): ApiError {
  if (error instanceof FileOperationError) {
    return {
      code: error.code,
      message: error.message,
      currentMtimeMs: error.currentMtimeMs
    }
  }

  return {
    code: 'unknown',
    message: error instanceof Error ? error.message : String(error)
  }
}

async function run<T>(operation: () => T | Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await operation() }
  } catch (error) {
    return { ok: false, error: toApiError(error) }
  }
}

function isExistingFile(path: string): boolean {
  if (!isAbsolute(path)) return false
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const CODE_EXTENSIONS = [
  'java',
  'sql',
  'py',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'json',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'xml',
  'yaml',
  'yml',
  'toml',
  'sh',
  'bash',
  'ps1',
  'bat',
  'cmd',
  'c',
  'h',
  'cpp',
  'hpp',
  'cc',
  'cs',
  'go',
  'rs',
  'php',
  'rb',
  'kt',
  'kts',
  'swift',
  'scala',
  'lua',
  'r',
  'pl',
  'dart',
  'clj'
]

function saveAsFilters(kind: SaveAsRequest['kind']): Electron.FileFilter[] {
  if (kind === 'markdown') {
    return [
      { name: 'Markdown 文档', extensions: ['md', 'markdown'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  }
  if (kind === 'text') {
    return [
      { name: '纯文本笔记', extensions: ['txt'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  }
  return [
    { name: '代码文件', extensions: CODE_EXTENSIONS },
    { name: '所有文件', extensions: ['*'] }
  ]
}

export function registerIpcHandlers(options: IpcOptions): void {
  ipcMain.handle('app:get-info', () => ({
    version: app.getVersion(),
    isDev: !app.isPackaged
  }))

  ipcMain.handle('app:get-initial-files', () => options.initialFiles)
  ipcMain.handle('app:get-launch-intent', () => options.launchIntent)

  ipcMain.handle('app:confirm-close', () => {
    options.confirmClose()
  })

  ipcMain.handle('app:open-default-apps-settings', async () => {
    try {
      await shell.openExternal('ms-settings:defaultapps?registeredAppUser=LineGap')
    } catch {
      await shell.openExternal('ms-settings:defaultapps')
    }
  })

  ipcMain.handle(
    'app:refresh-integration',
    async (): Promise<ApiResult<null>> => {
      return run(async () => {
        if (app.isPackaged && process.platform === 'win32') {
          registerShellMenus(process.execPath, true)
        }
        return null
      })
    }
  )

  ipcMain.handle('files:open-dialog', async (): Promise<ApiResult<string[]>> => {
    const dialogOptions: Electron.OpenDialogOptions = {
      title: '打开文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '支持的文件', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt', 'java', 'sql', 'py', 'js', 'ts', 'json', 'html', 'css', 'xml', 'yaml', 'yml', 'sh', 'ps1', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'php', 'rb'] },
        { name: 'Markdown 文档', extensions: ['md', 'markdown', 'mdown', 'mkd'] },
        { name: '纯文本笔记', extensions: ['txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    }
    const win = options.getMainWindow()
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled) return { ok: true, data: [] }
    return { ok: true, data: result.filePaths }
  })

  ipcMain.handle(
    'files:read',
    async (_event, path: string): Promise<ApiResult<FileReadResult>> => {
      return run(async () => {
        const result = await readMarkdownFile(path)
        openedPaths.add(path)
        return result
      })
    }
  )

  ipcMain.handle(
    'files:save',
    async (_event, request: SaveFileRequest): Promise<ApiResult<SaveFileResult>> => {
      return run(async () => {
        if (!openedPaths.has(request.path)) {
          throw new FileOperationError('invalid', '该文件未在行隙中打开，已拒绝写入')
        }
        const saved = await saveMarkdownFile(request)
        const historyId = await options.historyStore
          .record({
            path: request.path,
            content: request.content,
            encoding: request.encoding,
            eol: request.eol,
            reason: request.reason ?? 'manual'
          })
          .catch(() => null)
        return { ...saved, historyId: historyId ?? undefined }
      })
    }
  )

  ipcMain.handle(
    'files:save-as',
    async (_event, request: SaveAsRequest): Promise<ApiResult<SaveAsResult | null>> => {
      return run(async () => {
        const win = options.getMainWindow()
        const defaultName = request.suggestedName || '未命名.md'
        const dialogOptions: Electron.SaveDialogOptions = {
          title: '另存为',
          defaultPath: request.defaultDir
            ? join(request.defaultDir, defaultName)
            : defaultName,
          filters: saveAsFilters(request.kind),
          properties: ['createDirectory', 'showOverwriteConfirmation']
        }
        const result = win
          ? await dialog.showSaveDialog(win, dialogOptions)
          : await dialog.showSaveDialog(dialogOptions)

        if (result.canceled || !result.filePath) return null

        const savePath = result.filePath
        if (!isAbsolute(savePath)) {
          throw new FileOperationError('invalid', '保存路径必须是绝对路径')
        }

        let expectedMtimeMs = 0
        let allowRecreate = true
        try {
          const info = await fs.stat(savePath)
          expectedMtimeMs = info.mtimeMs
          allowRecreate = false
        } catch {
          // 新文件
        }

        const saved = await saveMarkdownFile({
          path: savePath,
          content: request.content,
          encoding: request.encoding,
          eol: request.eol,
          expectedMtimeMs,
          allowRecreate,
          reason: 'saveAs'
        })
        openedPaths.add(savePath)
        options.settings.set({ lastSaveDir: dirname(savePath) })
        const historyId = await options.historyStore
          .record({
            path: savePath,
            content: request.content,
            encoding: request.encoding,
            eol: request.eol,
            reason: 'saveAs'
          })
          .catch(() => null)

        return {
          path: savePath,
          name: basename(savePath),
          mtimeMs: saved.mtimeMs,
          historyId: historyId ?? undefined
        }
      })
    }
  )

  ipcMain.handle(
    'files:open-external',
    async (_event, url: string): Promise<ApiResult<null>> => {
      return run(async () => {
        if (!isAllowedExternalUrl(url)) {
          throw new FileOperationError('invalid', '不允许打开该链接')
        }
        await shell.openExternal(url)
        return null
      })
    }
  )

  ipcMain.handle(
    'files:open-system',
    async (_event, path: string): Promise<ApiResult<null>> => {
      return run(async () => {
        if (!isExistingFile(path)) {
          throw new FileOperationError('notfound', '文件不存在')
        }
        const error = await shell.openPath(path)
        if (error) throw new FileOperationError('io', error)
        return null
      })
    }
  )

  ipcMain.handle(
    'files:show-in-folder',
    async (_event, path: string): Promise<ApiResult<null>> => {
      return run(async () => {
        if (!isExistingFile(path)) {
          throw new FileOperationError('notfound', '文件不存在')
        }
        shell.showItemInFolder(path)
        return null
      })
    }
  )

  ipcMain.handle('files:watch', (_event, path: string) => {
    if (!isAbsolute(path) || !openedPaths.has(path)) return
    options.fileWatcher.watch(path)
  })

  ipcMain.handle('files:unwatch', (_event, path: string) => {
    options.fileWatcher.unwatch(path)
  })

  ipcMain.handle('window:toggle-fullscreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? options.getMainWindow()
    if (!win) return
    win.setFullScreen(!win.isFullScreen())
  })

  ipcMain.handle('window:set-theme', async (event, dark: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? options.getMainWindow()
    if (!win) return

    win.setBackgroundColor(dark ? '#17191d' : '#fefefe')
    if (process.platform === 'win32') {
      win.setTitleBarOverlay({
        color: dark ? '#1f2126' : '#f7f7f8',
        symbolColor: dark ? '#e8e8e8' : '#333333',
        height: 40
      })
    }
  })

  ipcMain.handle('settings:get', (): AppSettings => options.settings.get())

  ipcMain.handle('settings:set', (_event, patch: Partial<AppSettings>): AppSettings => {
    return options.settings.set(patch)
  })

  ipcMain.handle('themes:list', async (): Promise<ApiResult<ThemeMeta[]>> => {
    return run(() => scanThemes(options.themeDirs))
  })

  ipcMain.handle('themes:reload', async (): Promise<ApiResult<ThemeMeta[]>> => {
    return run(() => scanThemes(options.themeDirs))
  })

  ipcMain.handle('themes:import-dir', async (): Promise<ApiResult<ThemeMeta | null>> => {
    const win = options.getMainWindow()
    const dialogOptions: Electron.OpenDialogOptions = {
      title: '导入主题文件夹',
      properties: ['openDirectory']
    }
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled || !result.filePaths[0]) return { ok: true, data: null }
    return run(() => importThemeFromDir(result.filePaths[0], options.themeDirs.userDir))
  })

  ipcMain.handle('themes:import-css', async (): Promise<ApiResult<ThemeMeta | null>> => {
    const win = options.getMainWindow()
    const dialogOptions: Electron.OpenDialogOptions = {
      title: '导入主题 CSS',
      properties: ['openFile'],
      filters: [{ name: 'CSS 主题', extensions: ['css'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled || !result.filePaths[0]) return { ok: true, data: null }
    return run(() => importThemeFromCss(result.filePaths[0], options.themeDirs.userDir))
  })

  ipcMain.handle('themes:open-folder', async () => {
    await fs.mkdir(options.themeDirs.userDir, { recursive: true })
    await shell.openPath(options.themeDirs.userDir)
  })

  ipcMain.handle('drafts:list', async (): Promise<ApiResult<DraftRecord[]>> => {
    return run(() => options.draftStore.list())
  })

  ipcMain.handle('drafts:save', async (_event, draft: DraftRecord): Promise<ApiResult<null>> => {
    return run(async () => {
      await options.draftStore.save(draft)
      return null
    })
  })

  ipcMain.handle(
    'drafts:remove',
    async (_event, key: string): Promise<ApiResult<null>> => {
      return run(async () => {
        await options.draftStore.remove(key)
        return null
      })
    }
  )

  ipcMain.handle(
    'history:list',
    async (_event, path: string): Promise<ApiResult<HistoryVersionMeta[]>> => {
      return run(async () => {
        if (!isAbsolute(path)) throw new FileOperationError('invalid', '路径无效')
        return options.historyStore.list(path)
      })
    }
  )

  ipcMain.handle(
    'history:get',
    async (_event, path: string, id: string): Promise<ApiResult<HistoryVersion | null>> => {
      return run(async () => {
        if (!isAbsolute(path)) throw new FileOperationError('invalid', '路径无效')
        return options.historyStore.get(path, id)
      })
    }
  )

  ipcMain.handle(
    'history:record',
    async (_event, request: RecordHistoryRequest): Promise<ApiResult<string | null>> => {
      return run(async () => {
        if (!isAbsolute(request.path)) throw new FileOperationError('invalid', '路径无效')
        if (typeof request.content !== 'string') {
          throw new FileOperationError('invalid', '内容无效')
        }
        return options.historyStore.record({
          path: request.path,
          content: request.content,
          encoding: request.encoding,
          eol: request.eol,
          reason: request.reason ?? 'format'
        })
      })
    }
  )
}
