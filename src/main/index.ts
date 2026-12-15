import { app, BrowserWindow, Menu } from 'electron'
import { statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { APP_ID, USER_DATA_DIR_NAME } from '@shared/constants'
import type { LaunchIntent } from '@shared/types'
import { extractFilePaths, extractLaunchIntent, extractShellNewPath } from './args'
import { createDraftStore } from './drafts'
import { registerShellMenus } from './shell-integration'
import { createHistoryStore } from './history'
import { registerIpcHandlers } from './ipc'
import { installAssetProtocol, registerAssetScheme } from './markdown-assets'
import { migrateLegacyUserData } from './migrate'
import { createSettingsStore } from './settings'
import { createFileWatcher } from './watcher'
import { createMainWindow } from './window'

const userDataOverride = process.env.LINEGAP_USER_DATA
const userDataDir = userDataOverride
  ? resolve(userDataOverride)
  : join(app.getPath('appData'), USER_DATA_DIR_NAME)

app.setName(USER_DATA_DIR_NAME)
app.setPath('userData', userDataDir)

if (!userDataOverride) {
  migrateLegacyUserData(app.getPath('appData'), userDataDir)
}
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID)
}

registerAssetScheme()

function isExistingFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const SHELL_NEW_EXTENSIONS = new Set(['.md', '.markdown', '.txt'])

function prepareShellNewFile(argv: string[]): string | null {
  const raw = extractShellNewPath(argv)
  if (!raw) return null

  const absolute = resolve(raw)
  if (!SHELL_NEW_EXTENSIONS.has(extname(absolute).toLowerCase())) return null

  if (isExistingFile(absolute)) return absolute

  try {
    writeFileSync(absolute, '', { flag: 'wx' })
    return absolute
  } catch {
    return isExistingFile(absolute) ? absolute : null
  }
}

function collectStartupFiles(): string[] {
  const files = extractFilePaths(process.argv, isExistingFile)
  const devFile = process.env.LINEGAP_DEV_FILE

  if (!app.isPackaged && devFile) {
    const absolute = resolve(devFile)
    if (isExistingFile(absolute) && !files.includes(absolute)) {
      files.push(absolute)
    }
  }

  return files
}

function resolveIntentDir(dir: string | null): string | null {
  if (!dir) return null
  const absolute = resolve(dir)
  try {
    return statSync(absolute).isDirectory() ? absolute : null
  } catch {
    return null
  }
}

function collectLaunchIntent(): LaunchIntent | null {
  const raw = extractLaunchIntent(process.argv)
  if (!raw) return null
  return {
    kind: raw.kind,
    dir: resolveIntentDir(raw.dir) ?? app.getPath('desktop')
  }
}

let mainWindow: BrowserWindow | null = null
let pendingOpenFiles: string[] = []
let allowClose = false

function confirmClose(): void {
  allowClose = true
  mainWindow?.close()
}

function openFilesInWindow(paths: string[]): void {
  if (!mainWindow || paths.length === 0) return

  const contents = mainWindow.webContents
  if (contents.isLoadingMainFrame()) {
    pendingOpenFiles.push(...paths)
    contents.once('did-finish-load', () => {
      const pending = pendingOpenFiles.splice(0)
      if (pending.length > 0) contents.send('app:open-files', pending)
    })
    return
  }

  contents.send('app:open-files', paths)
}

function sendNewNote(intent: LaunchIntent): void {
  if (!mainWindow) return

  const contents = mainWindow.webContents
  if (contents.isLoadingMainFrame()) {
    contents.once('did-finish-load', () => contents.send('app:new-note', intent))
    return
  }

  contents.send('app:new-note', intent)
}

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  const initialFiles = collectStartupFiles()
  const startupShellNewFile = prepareShellNewFile(process.argv)
  if (startupShellNewFile && !initialFiles.includes(startupShellNewFile)) {
    initialFiles.push(startupShellNewFile)
  }
  const launchIntent = collectLaunchIntent()

  app.on('second-instance', (_event, argv) => {
    const win = mainWindow
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }

    const openedPaths = extractFilePaths(argv, isExistingFile)
    const shellNewFile = prepareShellNewFile(argv)
    if (shellNewFile && !openedPaths.includes(shellNewFile)) openedPaths.push(shellNewFile)
    openFilesInWindow(openedPaths)

    const raw = extractLaunchIntent(argv)
    if (raw) {
      sendNewNote({
        kind: raw.kind,
        dir: resolveIntentDir(raw.dir) ?? app.getPath('desktop')
      })
    }
  })

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    installAssetProtocol()

    if (process.platform === 'win32' && app.isPackaged) {
      registerShellMenus(process.execPath)
    }

    const settings = createSettingsStore(join(app.getPath('userData'), 'settings.json'))
    const draftStore = createDraftStore(join(app.getPath('userData'), 'drafts'))
    const historyStore = createHistoryStore(join(app.getPath('userData'), 'history'))
    const themeDirs = {
      builtinDir: app.isPackaged
        ? join(process.resourcesPath, 'themes')
        : join(app.getAppPath(), 'resources/themes'),
      userDir: join(app.getPath('userData'), 'themes')
    }
    const fileWatcher = createFileWatcher((event) => {
      mainWindow?.webContents.send('files:changed', event)
    })
    app.on('before-quit', () => fileWatcher.close())

    registerIpcHandlers({
      initialFiles,
      launchIntent,
      getMainWindow: () => mainWindow,
      confirmClose,
      settings,
      themeDirs,
      fileWatcher,
      draftStore,
      historyStore
    })
    function createAndWireWindow(): BrowserWindow {
      allowClose = false
      const win = createMainWindow(settings.get().window)
      mainWindow = win

      let boundsTimer: ReturnType<typeof setTimeout> | null = null
      let boundsTracking = false
      let boundsDirty = false

      function saveWindowBounds(): void {
        if (win.isDestroyed()) return
        const normal = win.getNormalBounds()
        settings.set({
          window: {
            ...normal,
            maximized: win.isMaximized()
          }
        })
        boundsDirty = false
      }

      function scheduleSaveWindowBounds(): void {
        if (!boundsTracking) return
        boundsDirty = true
        if (boundsTimer) clearTimeout(boundsTimer)
        boundsTimer = setTimeout(() => {
          boundsTimer = null
          saveWindowBounds()
        }, 400)
      }

      win.on('resize', scheduleSaveWindowBounds)
      win.on('move', scheduleSaveWindowBounds)
      win.on('maximize', scheduleSaveWindowBounds)
      win.on('unmaximize', scheduleSaveWindowBounds)

      // 窗口首次显示会触发一次 resize/move；等布局稳定后再开始记录，
      // 避免每次启动都把 Windows 的不可见边框重复累加进保存的尺寸。
      win.once('ready-to-show', () => {
        setTimeout(() => {
          boundsTracking = true
        }, 800)
      })

      win.on('close', (event) => {
        if (boundsDirty) saveWindowBounds()

        if (allowClose) return
        if (win.webContents.isDestroyed() || win.webContents.isLoadingMainFrame()) {
          allowClose = true
          return
        }
        event.preventDefault()
        win.webContents.send('app:request-close')
      })

      win.on('closed', () => {
        if (boundsTimer) {
          clearTimeout(boundsTimer)
          boundsTimer = null
        }
        mainWindow = null
      })

      return win
    }

    createAndWireWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createAndWireWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
