import { BrowserWindow, screen, shell } from 'electron'
import type { BrowserWindowConstructorOptions } from 'electron'
import { join } from 'path'
import type { WindowBounds } from '@shared/types'
import { isVisibleOnSomeDisplay } from './window-bounds'

export function createMainWindow(bounds?: WindowBounds): BrowserWindow {
  const options: BrowserWindowConstructorOptions = {
    width: bounds?.width ?? 1180,
    height: bounds?.height ?? 820,
    minWidth: 720,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#fefefe',
    title: '行隙',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#f7f7f8',
      symbolColor: '#333333',
      height: 40
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  }

  if (
    bounds &&
    isVisibleOnSomeDisplay(
      bounds,
      screen.getAllDisplays().map((display) => display.workArea)
    )
  ) {
    options.x = bounds.x ?? undefined
    options.y = bounds.y ?? undefined
  }

  const win = new BrowserWindow(options)

  win.once('ready-to-show', () => {
    if (bounds?.maximized) win.maximize()
    win.show()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault()
    }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void win.loadURL(rendererUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}
