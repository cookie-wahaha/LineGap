import type { AppSettings } from './types'

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'classic',
  fontSize: 15,
  contentWidth: 900,
  fontFamily: 'theme',
  splitRatio: 0.5,
  restoreSession: true,
  autoSave: true,
  noteHighlightColor: '#facc15',
  noteTapeColor: '#ffffff',
  notePaperColor: '#fff6c8',
  noteFastenerStyle: 'tape',
  lastSaveDir: null,
  recent: [],
  lastSession: { tabs: [], active: null },
  window: {
    width: 1180,
    height: 820,
    x: null,
    y: null,
    maximized: false
  }
}
