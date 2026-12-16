<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { classifyHref } from '@shared/paths'
import { serializeNotesBlock } from '@shared/document'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type {
  AppSettings,
  HistoryVersionMeta,
  LaunchIntent
} from '@shared/types'
import TitleBar from './components/TitleBar.vue'
import TabBar from './components/TabBar.vue'
import EmptyState from './components/EmptyState.vue'
import ThemePopover from './components/ThemePopover.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import ExternalChangeBanner from './components/ExternalChangeBanner.vue'
import ToastStack from './components/ToastStack.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import StatusBar from './components/StatusBar.vue'
import AppMenu from './components/AppMenu.vue'
import ShortcutsDialog from './components/ShortcutsDialog.vue'
import HistoryDialog from './components/HistoryDialog.vue'
import ContextMenu from './components/ContextMenu.vue'
import NotePopover from './components/NotePopover.vue'
import NoteSticker from './components/NoteSticker.vue'
import MarkdownPreview from './preview/MarkdownPreview.vue'
import { resolveFontFamily } from './preview/theme'
import { countText } from './lib/wordcount'
import { contrastColor } from './lib/colors'
import { formatDocument } from './lib/format'
import {
  anchorFromElement,
  buildNotesCopyText,
  buildNotesSummary,
  createNote as buildNote,
  type NoteAnchor,
  type NoteSelection
} from './lib/notes'
import type { MenuItem } from './lib/menu'
import { copySession, isSameSession, sessionFromTabs, touchRecent } from './lib/recent'
import {
  createTabsStore,
  type CloseChoice,
  type ConflictChoice,
  type Tab
} from './stores/tabs'
import { chooseDialog, dialogState } from './stores/dialogs'
import { createSettingsStore } from './stores/settings'
import { createThemesStore } from './stores/themes'
import { toastStore } from './stores/toasts'

const SplitEditor = defineAsyncComponent(() => import('./editor/SplitEditor.vue'))
const CodePane = defineAsyncComponent(() => import('./editor/CodePane.vue'))

const version = ref('0.2.0')
const lightboxSrc = ref<string | null>(null)
const themeMenuOpen = ref(false)
const menuOpen = ref(false)
const helpOpen = ref(false)
const historyOpen = ref(false)
const historyVersions = ref<HistoryVersionMeta[]>([])
const historyFileName = ref('')
const historyFilePath = ref<string | null>(null)
const settingsOpen = ref(false)
const contextMenu = ref<{ x: number; y: number; items: MenuItem[] } | null>(null)
const pendingSelection = ref<NoteSelection | null>(null)
const pendingNotePosition = ref<{ x: number; y: number } | null>(null)
const openNote = ref<{ tabId: string; noteId: string; anchor: NoteAnchor } | null>(null)
const noteDialog = ref<{
  mode: 'create' | 'edit'
  tabId: string
  noteId?: string
  quote: string
  note: string
  selection?: NoteSelection
} | null>(null)

async function askUnsavedChoice(
  tab: Tab,
  message: string,
  saveLabel = '保存',
  discardLabel = '不保存'
): Promise<CloseChoice> {
  return chooseDialog<CloseChoice>({
    title: '未保存的修改',
    message,
    buttons: [
      { label: saveLabel, value: 'save', tone: 'primary' },
      { label: discardLabel, value: 'discard', tone: 'danger' },
      { label: '取消', value: 'cancel', tone: 'ghost' }
    ],
    cancelValue: 'cancel'
  })
}

const settingsStore = createSettingsStore(window.api)
const themesStore = createThemesStore(window.api)
const { settings } = settingsStore

const tabsStore = createTabsStore({
  read: (path) => window.api.files.read(path),
  save: (request) => window.api.files.save(request),
  saveAs: (request) => window.api.files.saveAs(request),
  saveDraft: async (draft) => {
    const result = await window.api.drafts.save(draft)
    if (!result.ok) throw new Error(result.error.message)
  },
  removeDraft: async (key) => {
    const result = await window.api.drafts.remove(key)
    if (!result.ok) throw new Error(result.error.message)
  },
  getSaveDir: () => settings.lastSaveDir,
  rememberSaveDir: (dir) => settingsStore.patch({ lastSaveDir: dir }),
  askCloseDirty: (tab) =>
    askUnsavedChoice(tab, `“${tab.name}”有未保存的修改，关闭后将丢失。`, '保存并关闭'),
  askConflict: (tab, error) =>
    chooseDialog<ConflictChoice>({
      title: '文件已在磁盘上被修改',
      message: `“${tab.name}”在行隙之外有了新的内容。当前保存会覆盖磁盘上的版本。`,
      details: error.currentMtimeMs
        ? [`磁盘文件修改时间：${new Date(error.currentMtimeMs).toLocaleString()}`]
        : undefined,
      buttons: [
        { label: '覆盖磁盘文件', value: 'overwrite', tone: 'danger' },
        { label: '重新加载（丢弃我的修改）', value: 'reload', tone: 'ghost' },
        { label: '取消', value: 'cancel', tone: 'ghost' }
      ],
      cancelValue: 'cancel'
    }),
  askRecreate: async (tab) => {
    const choice = await chooseDialog<'recreate' | 'cancel'>({
      title: '文件已被删除',
      message: `“${tab.name}”已不在原位置。保存会重新创建这个文件。`,
      buttons: [
        { label: '重新创建', value: 'recreate', tone: 'primary' },
        { label: '取消', value: 'cancel', tone: 'ghost' }
      ],
      cancelValue: 'cancel'
    })
    return choice === 'recreate'
  },
  notify: (message, type) => toastStore.push(message, type)
})

const {
  tabs,
  activeId,
  activeTab,
  dirtyTabs,
  openPaths,
  newTab,
  activate,
  reorderTab,
  closeTab,
  updateContent,
  updateNotes,
  saveTab,
  saveAsTab,
  saveActiveAs,
  saveAllDirty,
  restoreDrafts,
  flushDrafts,
  setMode,
  setAutoSave,
  openHistorySnapshot,
  openSummaryTab
} = tabsStore

const stickyNote = computed(() => {
  const state = openNote.value
  if (!state) return null
  const tab = tabs.find((item) => item.id === state.tabId)
  const note = tab?.notes.find((item) => item.id === state.noteId)
  if (!tab || !note) return null
  return { state, tab, note }
})

const stickyEditable = computed(
  () => Boolean(stickyNote.value && !stickyNote.value.tab.readOnly && !stickyNote.value.tab.snapshot)
)

const {
  themes: availableThemes,
  selectedId: selectedThemeId,
  current: currentTheme
} = themesStore

const themeDark = computed(() => currentTheme.value?.dark ?? false)
const themeCss = computed(() => currentTheme.value?.css ?? '')
const resolvedFontFamily = computed(() =>
  resolveFontFamily(currentTheme.value, settings.fontFamily)
)
const noteMarkContrast = computed(() => contrastColor(settings.noteHighlightColor))

const hasActiveTab = computed(() => activeTab.value !== null)
const canEdit = computed(() => Boolean(activeTab.value && !activeTab.value.readOnly))
const hasNotes = computed(() => Boolean(activeTab.value?.notes.length))
const hasHistory = computed(() => Boolean(activeTab.value?.path))
const canFormat = computed(() =>
  Boolean(
    activeTab.value?.language &&
      ['java', 'sql', 'python', 'javascript', 'typescript', 'json', 'html', 'css'].includes(
        activeTab.value.language
      )
  )
)
const wordCount = computed(() => (activeTab.value ? countText(activeTab.value.content).chars : 0))

async function openFiles(): Promise<void> {
  const result = await window.api.files.openDialog()
  if (!result.ok) {
    toastStore.push(`打开文件失败：${result.error.message}`, 'error')
    return
  }
  await openPaths(result.data)
}

function addRecent(path: string): void {
  const next = touchRecent(settings.recent, path)
  const unchanged =
    next.length === settings.recent.length &&
    next.every((item, index) => item === settings.recent[index])

  if (!unchanged) settingsStore.patch({ recent: next })
}

async function openRecent(path: string): Promise<void> {
  await openPaths([path])
  const opened = tabs.some(
    (tab) =>
      tab.path &&
      tab.path.replace(/\//g, '\\').toLowerCase() === path.replace(/\//g, '\\').toLowerCase()
  )
  if (!opened) {
    settingsStore.patch({
      recent: settings.recent.filter(
        (item) => item.replace(/\//g, '\\').toLowerCase() !== path.replace(/\//g, '\\').toLowerCase()
      )
    })
  }
}

function handleDrop(event: DragEvent): void {
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length === 0) return

  const paths = files
    .map((file) => window.api.files.getPathForFile(file))
    .filter((path) => Boolean(path))

  if (paths.length === 0) {
    toastStore.push('无法读取拖入的文件路径', 'error')
    return
  }

  void openPaths(paths)
}

async function handleEdit(): Promise<void> {
  const tab = activeTab.value
  if (!tab || tab.readOnly || tab.kind !== 'markdown') return

  if (tab.mode === 'view') {
    setMode(tab.id, 'edit')
  } else {
    await exitEdit()
  }
}

async function exitEdit(): Promise<void> {
  const tab = activeTab.value
  if (!tab || tab.mode !== 'edit') return

  if (tabsStore.isDirty(tab)) {
    const choice = await askUnsavedChoice(
      tab,
      `“${tab.name}”还有未保存的修改，完成编辑前要保存吗？`,
      '保存并完成',
      '不保存'
    )

    if (choice === 'cancel') return
    if (choice === 'save') {
      const saved = await saveTab(tab.id)
      if (!saved) return
    }
  }

  setMode(tab.id, 'view')
}

async function saveActive(): Promise<void> {
  const tab = activeTab.value
  if (!tab) return
  await saveTab(tab.id)
}

function handleContentUpdate(value: string): void {
  const tab = activeTab.value
  if (tab) updateContent(tab.id, value)
}

async function handleFormat(): Promise<void> {
  const tab = activeTab.value
  if (!tab?.language || !canFormat.value || tab.readOnly) {
    toastStore.push('当前文件不支持格式化', 'info')
    return
  }

  if (tab.mode !== 'edit') setMode(tab.id, 'edit')
  toastStore.push('正在格式化…', 'info', 1200)

  const source = tab.content

  try {
    if (tab.path) {
      const snapshot = await window.api.history.record({
        path: tab.path,
        content: tab.kind === 'code' ? source : serializeNotesBlock(source, tab.notes),
        encoding: tab.encoding,
        eol: tab.eol,
        reason: 'format'
      })
      if (!snapshot.ok) {
        toastStore.push(`格式化前留档失败：${snapshot.error.message}`, 'error')
      }
    }

    const formatted = await formatDocument(tab.language, source)
    if (formatted === source) {
      toastStore.push('格式没有变化', 'info')
      return
    }
    if (tab.content !== source) {
      toastStore.push('文档在格式化期间发生了变化，已取消', 'info')
      return
    }
    updateContent(tab.id, formatted, { suppressAutoSave: true })
    toastStore.push('已格式化，可用 Ctrl+Z 撤销；文件尚未保存')
  } catch (error) {
    toastStore.push(`格式化失败：${(error as Error).message}`, 'error')
  }
}

async function openHistory(): Promise<void> {
  const tab = activeTab.value
  if (!tab?.path) {
    toastStore.push('未保存的笔记还没有历史版本', 'info')
    return
  }

  const result = await window.api.history.list(tab.path)
  if (!result.ok) {
    toastStore.push(`读取历史版本失败：${result.error.message}`, 'error')
    return
  }

  historyFilePath.value = tab.path
  historyFileName.value = tab.name
  historyVersions.value = result.data
  historyOpen.value = true
  menuOpen.value = false
}

async function openHistoryVersion(version: HistoryVersionMeta): Promise<void> {
  const path = historyFilePath.value
  if (!path) return

  const result = await window.api.history.get(path, version.id)
  if (!result.ok || !result.data) {
    toastStore.push('无法读取该历史版本', 'error')
    return
  }

  openHistorySnapshot({
    sourcePath: path,
    name: historyFileName.value,
    savedAt: result.data.savedAt,
    content: result.data.content,
    encoding: result.data.encoding,
    eol: result.data.eol
  })
  historyOpen.value = false
}

function createDocument(kind: 'markdown' | 'text'): void {
  menuOpen.value = false
  newTab(kind)
}

function openContextMenu(x: number, y: number, items: MenuItem[]): void {
  contextMenu.value = { x, y, items }
}

function handleRequestNote(selection: NoteSelection, x: number, y: number): void {
  const tab = activeTab.value
  if (!tab || tab.readOnly || tab.kind === 'code') return

  pendingSelection.value = selection
  pendingNotePosition.value = { x, y }
  openContextMenu(x, y, [
    { id: 'add-note', label: '增加笔记' },
    { id: 'copy-quote', label: '复制选中的文字' },
    { id: 'notes-summary', label: '笔记归档', disabled: tab.notes.length === 0 },
    {
      id: 'notes-clear',
      label: '一键清除笔记',
      danger: true,
      disabled: tab.notes.length === 0 || tab.readOnly
    }
  ])
}

function handleBlankContextMenu(event: MouseEvent): void {
  if (contextMenu.value) return
  const tab = activeTab.value
  openContextMenu(event.clientX, event.clientY, [
    { id: 'new-markdown', label: '新建 Markdown 笔记' },
    { id: 'new-text', label: '新建文本笔记' },
    { id: 'open-file', label: '打开文件' },
    { id: 'save', label: '保存', disabled: !tab },
    { id: 'notes-summary', label: '笔记归档', disabled: !tab?.notes.length },
    {
      id: 'notes-clear',
      label: '一键清除笔记',
      danger: true,
      disabled: !tab?.notes.length || tab.readOnly
    }
  ])
}

function handleTabMenu(id: string, x: number, y: number): void {
  const tab = tabs.find((item) => item.id === id)
  if (!tab) return

  activate(id)
  openContextMenu(x, y, [
    { id: 'save-as', label: '另存为…', disabled: Boolean(tab.snapshot) },
    { id: 'history', label: '历史版本…', disabled: !tab.path },
    { id: 'show-in-folder', label: '在文件夹中显示', disabled: !tab.path },
    { id: 'copy-path', label: '复制完整路径', disabled: !tab.path },
    { id: 'notes-summary', label: '笔记归档', disabled: tab.notes.length === 0 },
    {
      id: 'notes-clear',
      label: '一键清除笔记',
      danger: true,
      disabled: tab.notes.length === 0 || tab.readOnly
    },
    { id: 'close-tab', label: '关闭标签', danger: true },
    { id: 'close-others', label: '关闭其他标签' },
    { id: 'close-all', label: '关闭全部标签', danger: true }
  ])
}

function closeNoteSticker(): void {
  openNote.value = null
}

function handleStickyPointerDown(event: PointerEvent): void {
  if (!openNote.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest('.note-sticker, [data-note-id], [data-note-toggle]')) return
  closeNoteSticker()
}

function handleStickyScroll(event: Event): void {
  if (!openNote.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest?.('.note-sticker')) return
  closeNoteSticker()
}

function toggleNote(id: string, anchor: NoteAnchor): void {
  const tab = activeTab.value
  if (!tab || !tab.notes.some((item) => item.id === id)) return

  if (openNote.value?.tabId === tab.id && openNote.value.noteId === id) {
    closeNoteSticker()
    return
  }

  openNote.value = { tabId: tab.id, noteId: id, anchor }
}

function editNote(id: string, tabId?: string): void {
  const tab = tabId ? tabs.find((item) => item.id === tabId) : activeTab.value
  const note = tab?.notes.find((item) => item.id === id)
  if (!tab || !note || tab.readOnly || tab.snapshot) return

  noteDialog.value = {
    mode: 'edit',
    tabId: tab.id,
    noteId: note.id,
    quote: note.quote,
    note: note.note
  }
}

async function deleteNote(id: string, tabId?: string): Promise<void> {
  const tab = tabId ? tabs.find((item) => item.id === tabId) : activeTab.value
  const note = tab?.notes.find((item) => item.id === id)
  if (!tab || !note || tab.readOnly || tab.snapshot) return

  const choice = await chooseDialog<'delete' | 'cancel'>({
    title: '删除笔记',
    message: '确定要删除这条笔记吗？原文不会受到影响。',
    details: [note.note],
    buttons: [
      { label: '删除', value: 'delete', tone: 'danger' },
      { label: '取消', value: 'cancel', tone: 'ghost' }
    ],
    cancelValue: 'cancel'
  })
  if (choice !== 'delete') return

  updateNotes(
    tab.id,
    tab.notes.filter((item) => item.id !== id)
  )
  if (openNote.value?.noteId === id) closeNoteSticker()
  if (noteDialog.value?.noteId === id) noteDialog.value = null
}

async function openNoteAtHighlight(
  tabId: string,
  noteId: string,
  fallback?: { x: number; y: number }
): Promise<void> {
  await nextTick()
  await new Promise((resolve) => requestAnimationFrame(resolve))

  const preview = document.querySelector('.preview-host')?.shadowRoot
  const previewMark = Array.from(
    preview?.querySelectorAll<HTMLElement>('mark.linegap-note-mark') ?? []
  ).find((element) => element.dataset.noteId === noteId)
  const editorMark = Array.from(
    document.querySelectorAll<HTMLElement>('.cm-linegap-note')
  ).find((element) => element.dataset.noteId === noteId)
  const element = previewMark ?? editorMark

  const anchor = element
    ? anchorFromElement(element)
    : fallback
      ? { left: fallback.x, top: fallback.y, right: fallback.x, bottom: fallback.y }
      : null
  if (anchor) openNote.value = { tabId, noteId, anchor }
}

function saveNote(text: string): void {
  const dialog = noteDialog.value
  const tab = dialog ? tabs.find((item) => item.id === dialog.tabId) : null
  if (!dialog || !tab) return

  if (dialog.mode === 'create' && dialog.selection) {
    const note = buildNote(dialog.selection, text)
    updateNotes(tab.id, [...tab.notes, note])
    const position = pendingNotePosition.value
    pendingNotePosition.value = null
    void openNoteAtHighlight(tab.id, note.id, position ?? undefined)
  } else if (dialog.mode === 'edit' && dialog.noteId) {
    updateNotes(
      tab.id,
      tab.notes.map((note) =>
        note.id === dialog.noteId
          ? { ...note, note: text, updatedAt: new Date().toISOString() }
          : note
      )
    )
  }

  noteDialog.value = null
}

function openNotesSummary(tab: Tab | null = activeTab.value): void {
  if (!tab || tab.notes.length === 0) {
    toastStore.push('当前文档还没有笔记', 'info')
    return
  }

  openSummaryTab(
    `${tab.name} · 笔记归档`,
    buildNotesSummary(tab.name, tab.notes),
    buildNotesCopyText(tab.notes)
  )
  menuOpen.value = false
}

async function copySummaryNotes(): Promise<void> {
  const text = activeTab.value?.summaryCopyText ?? ''
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toastStore.push('已复制原文和笔记')
  } catch {
    toastStore.push('复制失败', 'error')
  }
}

async function clearAllNotes(tab: Tab | null = activeTab.value): Promise<void> {
  menuOpen.value = false
  if (!tab || tab.notes.length === 0) return
  if (tab.readOnly || tab.snapshot) {
    toastStore.push('只读文档不能清除笔记', 'info')
    return
  }

  const count = tab.notes.length
  const choice = await chooseDialog<'clear' | 'cancel'>({
    title: '一键清除笔记',
    message: `确定要清除“${tab.name}”里的全部 ${count} 条笔记吗？`,
    details: ['原文不会受影响；保存后文件末尾的隐藏笔记块也会一起移除。'],
    buttons: [
      { label: `全部清除（${count} 条）`, value: 'clear', tone: 'danger' },
      { label: '取消', value: 'cancel', tone: 'ghost' }
    ],
    cancelValue: 'cancel'
  })
  if (choice !== 'clear') return

  updateNotes(tab.id, [])
  if (openNote.value?.tabId === tab.id) closeNoteSticker()
  toastStore.push(`已清除 ${count} 条笔记`)
}

async function handleContextSelect(id: string): Promise<void> {
  contextMenu.value = null
  const tab = activeTab.value
  const selection = pendingSelection.value
  const notePosition = pendingNotePosition.value
  pendingSelection.value = null
  pendingNotePosition.value = null

  if (id === 'new-markdown') {
    createDocument('markdown')
    return
  }

  if (id === 'new-text') {
    createDocument('text')
    return
  }

  if (id === 'open-file') {
    await openFiles()
    return
  }

  if (id === 'save') {
    await saveActive()
    return
  }

  if (id === 'add-note' && selection && tab) {
    pendingNotePosition.value = notePosition
    noteDialog.value = {
      mode: 'create',
      tabId: tab.id,
      quote: selection.quote,
      note: '',
      selection
    }
    return
  }

  if (id === 'copy-quote' && selection) {
    await navigator.clipboard.writeText(selection.quote)
    toastStore.push('已复制选中的文字')
    return
  }

  if (id === 'notes-summary') {
    openNotesSummary(tab)
    return
  }

  if (id === 'notes-clear') {
    await clearAllNotes(tab)
    return
  }

  if (id === 'history') {
    void openHistory()
    return
  }

  if (id === 'copy-path' && tab?.path) {
    await navigator.clipboard.writeText(tab.path)
    toastStore.push('已复制完整路径')
    return
  }

  if (id === 'show-in-folder' && tab?.path) {
    const result = await window.api.files.showInFolder(tab.path)
    if (!result.ok) toastStore.push(result.error.message, 'error')
    return
  }

  if (id === 'save-as' && tab) {
    await saveAsTab(tab.id)
    return
  }

  if (id === 'close-tab' && tab) {
    await closeTab(tab.id)
    return
  }

  if (id === 'close-others' && tab) {
    for (const item of [...tabs]) {
      if (item.id === tab.id) continue
      await closeTab(item.id)
      if (tabs.some((candidate) => candidate.id === item.id)) break
    }
    return
  }

  if (id === 'close-all') {
    for (const item of [...tabs]) {
      await closeTab(item.id)
      if (tabs.some((candidate) => candidate.id === item.id)) break
    }
  }
}

function openHelp(): void {
  menuOpen.value = false
  helpOpen.value = true
}

function openMenu(): void {
  menuOpen.value = true
  themeMenuOpen.value = false
  settingsOpen.value = false
  helpOpen.value = false
}

function reloadExternal(): void {
  const tab = activeTab.value
  if (tab) void tabsStore.reload(tab.id)
}

function keepExternal(): void {
  const tab = activeTab.value
  if (!tab) return
  tabsStore.setExternalChange(tab.id, false)
  toastStore.push('已保留当前内容，保存时会再次确认磁盘状态')
}

async function handleCloseRequest(): Promise<void> {
  const dirty = [...dirtyTabs.value]
  const savedDirty = dirty.filter((tab) => tab.path !== null)

  if (settings.autoSave) {
    for (const tab of savedDirty) {
      const saved = await saveTab(tab.id, { reason: 'close' })
      if (!saved) {
        const keepDraft = await chooseDialog<'keep' | 'cancel'>({
          title: '保存失败',
          message: `“${tab.name}”没能写入磁盘。可以先保留草稿并关闭，下次打开再处理。`,
          buttons: [
            { label: '保留草稿并关闭', value: 'keep', tone: 'primary' },
            { label: '取消', value: 'cancel', tone: 'ghost' }
          ],
          cancelValue: 'cancel'
        })
        if (keepDraft === 'keep') {
          await flushDrafts()
          await settingsStore.flush()
          await window.api.app.confirmClose()
        }
        return
      }
    }
    await flushDrafts()
    await settingsStore.flush()
    await window.api.app.confirmClose()
    return
  }

  if (dirty.length === 0) {
    await flushDrafts()
    await settingsStore.flush()
    await window.api.app.confirmClose()
    return
  }

  const choice = await chooseDialog<'save' | 'keepDraft' | 'cancel'>({
    title: '关闭行隙',
    message: `有 ${dirty.length} 个文档尚未保存：`,
    details: dirty.map((tab) => tab.path ?? `${tab.name}（草稿）`),
    buttons: [
      { label: '全部保存并关闭', value: 'save', tone: 'primary' },
      { label: '保留草稿并关闭', value: 'keepDraft', tone: 'ghost' },
      { label: '取消', value: 'cancel', tone: 'ghost' }
    ],
    cancelValue: 'cancel'
  })

  if (choice === 'cancel') return

  if (choice === 'save') {
    const saved = await saveAllDirty()
    if (!saved) return
  }

  await flushDrafts()
  await settingsStore.flush()
  await window.api.app.confirmClose()
}

async function handleOpenLink(href: string): Promise<void> {
  const tab = activeTab.value
  if (!tab) return

  const classified = classifyHref(tab.path ?? '', href)

  if (classified.kind === 'external' && classified.url) {
    const result = await window.api.files.openExternal(classified.url)
    if (!result.ok) toastStore.push(result.error.message, 'error')
    return
  }

  if (!tab.path) {
    toastStore.push('未保存的文件无法解析相对链接', 'info')
    return
  }

  if (classified.kind === 'markdown' && classified.absolutePath) {
    await openPaths([classified.absolutePath])
    return
  }

  if (classified.kind === 'local' && classified.absolutePath) {
    const result = await window.api.files.openSystem(classified.absolutePath)
    if (!result.ok) toastStore.push(result.error.message, 'error')
    return
  }

  if (classified.kind === 'invalid') {
    toastStore.push('该链接无法打开', 'error')
  }
}

function closeLightbox(): void {
  lightboxSrc.value = null
}

function selectTheme(id: string): void {
  themesStore.select(id)
  settingsStore.patch({ theme: id })
}

async function ensureThemesReloaded(): Promise<void> {
  try {
    await themesStore.reload()
  } catch (error) {
    toastStore.push(`加载主题失败：${(error as Error).message}`, 'error')
  }
}

async function openThemeMenu(): Promise<void> {
  themeMenuOpen.value = true
  menuOpen.value = false
  settingsOpen.value = false
  await ensureThemesReloaded()
}

function openSettings(): void {
  settingsOpen.value = true
  themeMenuOpen.value = false
  menuOpen.value = false
}

async function refreshIntegration(): Promise<void> {
  const result = await window.api.app.refreshIntegration()
  if (!result.ok) {
    toastStore.push(`注册右键菜单失败：${result.error.message}`, 'error')
    return
  }
  toastStore.push('已重新注册右键与打开方式')
}

function closeSettings(): void {
  settingsOpen.value = false
  void settingsStore.flush()
}

async function importThemeDir(): Promise<void> {
  try {
    const theme = await themesStore.importDir()
    if (theme) {
      selectTheme(theme.id)
      toastStore.push(`已导入主题「${theme.name}」`)
    }
  } catch (error) {
    toastStore.push(`导入主题失败：${(error as Error).message}`, 'error')
  }
}

async function importThemeCss(): Promise<void> {
  try {
    const theme = await themesStore.importCss()
    if (theme) {
      selectTheme(theme.id)
      toastStore.push(`已导入主题「${theme.name}」`)
    }
  } catch (error) {
    toastStore.push(`导入主题失败：${(error as Error).message}`, 'error')
  }
}

async function openThemeFolder(): Promise<void> {
  try {
    await themesStore.openFolder()
  } catch (error) {
    toastStore.push(`打开主题文件夹失败：${(error as Error).message}`, 'error')
  }
}

function updateSettings(patch: Partial<AppSettings>): void {
  settingsStore.patch(patch)
}

function resetSettings(): void {
  settingsStore.patch({
    theme: DEFAULT_SETTINGS.theme,
    fontSize: DEFAULT_SETTINGS.fontSize,
    contentWidth: DEFAULT_SETTINGS.contentWidth,
    fontFamily: DEFAULT_SETTINGS.fontFamily,
    splitRatio: DEFAULT_SETTINGS.splitRatio,
    restoreSession: DEFAULT_SETTINGS.restoreSession,
    autoSave: DEFAULT_SETTINGS.autoSave,
    noteHighlightColor: DEFAULT_SETTINGS.noteHighlightColor,
    noteTapeColor: DEFAULT_SETTINGS.noteTapeColor,
    notePaperColor: DEFAULT_SETTINGS.notePaperColor,
    noteFastenerStyle: DEFAULT_SETTINGS.noteFastenerStyle
  })
  themesStore.select('classic')
  toastStore.push('已恢复默认设置')
}

function resetNoteSettings(): void {
  settingsStore.patch({
    noteHighlightColor: DEFAULT_SETTINGS.noteHighlightColor,
    noteTapeColor: DEFAULT_SETTINGS.noteTapeColor,
    notePaperColor: DEFAULT_SETTINGS.notePaperColor,
    noteFastenerStyle: DEFAULT_SETTINGS.noteFastenerStyle
  })
}

async function openDefaultAppsSettings(): Promise<void> {
  try {
    await window.api.app.openDefaultAppsSettings()
  } catch (error) {
    toastStore.push(`打开系统设置失败：${(error as Error).message}`, 'error')
  }
}

function adjustFontSize(delta: number | null): void {
  const next =
    delta === null
      ? DEFAULT_SETTINGS.fontSize
      : Math.min(22, Math.max(13, settings.fontSize + delta))
  settingsStore.patch({ fontSize: next })
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented) return
  if (noteDialog.value || dialogState.current) return

  if (event.key === 'F1') {
    event.preventDefault()
    helpOpen.value = true
    menuOpen.value = false
    return
  }

  if (event.key === 'F11') {
    event.preventDefault()
    void window.api.window.toggleFullscreen()
    return
  }

  if (event.altKey && event.shiftKey && event.code === 'KeyF') {
    event.preventDefault()
    void handleFormat()
    return
  }

  const control = event.ctrlKey || event.metaKey

  if (event.key === 'Escape' && lightboxSrc.value) {
    event.preventDefault()
    closeLightbox()
    return
  }

  if (event.key === 'Escape' && openNote.value) {
    event.preventDefault()
    closeNoteSticker()
    return
  }

  if (event.key === 'Escape') {
    if (
      settingsOpen.value ||
      themeMenuOpen.value ||
      menuOpen.value ||
      helpOpen.value ||
      historyOpen.value ||
      contextMenu.value ||
      noteDialog.value ||
      dialogState.current
    ) {
      return
    }
    if (activeTab.value?.kind === 'markdown' && activeTab.value.mode === 'edit') {
      event.preventDefault()
      void exitEdit()
    }
    return
  }

  if (!control) return

  if (
    settingsOpen.value ||
    themeMenuOpen.value ||
    menuOpen.value ||
    helpOpen.value ||
    historyOpen.value ||
    contextMenu.value ||
    dialogState.current
  ) {
    return
  }

  if (event.key === '=' || event.key === '+') {
    event.preventDefault()
    adjustFontSize(1)
    return
  }

  if (event.key === '-') {
    event.preventDefault()
    adjustFontSize(-1)
    return
  }

  if (event.key === '0') {
    event.preventDefault()
    adjustFontSize(null)
    return
  }

  if (event.key.toLowerCase() === 's' && event.shiftKey) {
    event.preventDefault()
    void saveActiveAs()
    return
  }

  if (event.key.toLowerCase() === 's') {
    if (!activeTab.value) return
    event.preventDefault()
    void saveActive()
    return
  }

  if (event.key.toLowerCase() === 'n' && event.shiftKey) {
    event.preventDefault()
    newTab('text')
    return
  }

  if (event.key.toLowerCase() === 'n') {
    event.preventDefault()
    newTab('markdown')
    return
  }

  if (event.key.toLowerCase() === 'e') {
    if (!activeTab.value) return
    event.preventDefault()
    void handleEdit()
    return
  }

  if (event.key.toLowerCase() === 'o') {
    event.preventDefault()
    void openFiles()
    return
  }

  if (event.key.toLowerCase() === 'w') {
    const id = activeId.value
    if (!id) return
    event.preventDefault()
    void closeTab(id)
    return
  }

  if (event.key === 'Tab' && tabs.length > 1) {
    event.preventDefault()
    const index = tabs.findIndex((tab) => tab.id === activeId.value)
    const offset = event.shiftKey ? -1 : 1
    const next = tabs[(index + offset + tabs.length) % tabs.length]
    activate(next.id)
  }
}

let unsubscribeOpenFiles: (() => void) | null = null
let unsubscribeNewNote: (() => void) | null = null
let unsubscribeClose: (() => void) | null = null
let unsubscribeFilesChanged: (() => void) | null = null
const watchedPaths = new Set<string>()

watch(
  () => tabs.map((tab) => tab.path).filter((path): path is string => path !== null),
  (paths) => {
    const next = new Set(paths)

    for (const path of [...watchedPaths]) {
      if (!next.has(path)) {
        watchedPaths.delete(path)
        void window.api.files.unwatch(path)
      }
    }

    for (const path of next) {
      if (!watchedPaths.has(path)) {
        watchedPaths.add(path)
        void window.api.files.watch(path)
      }
    }
  },
  { immediate: true }
)

onMounted(async () => {
  try {
    const info = await window.api.app.getInfo()
    version.value = info.version
  } catch {
    // 版本显示失败不影响使用
  }

  try {
    await Promise.all([settingsStore.load(), themesStore.load()])
    themesStore.selectedId.value = settings.theme
    if (themesStore.current.value?.id !== settings.theme) {
      themesStore.selectedId.value = 'classic'
    }
  } catch (error) {
    toastStore.push(`主题加载失败：${(error as Error).message}`, 'error')
  }


  unsubscribeOpenFiles = window.api.app.onOpenFiles((paths) => {
    void openPaths(paths)
  })

  unsubscribeNewNote = window.api.app.onNewNote((intent) => {
    if (intent.dir) settingsStore.patch({ lastSaveDir: intent.dir })
    newTab(intent.kind)
  })

  unsubscribeClose = window.api.app.onRequestClose(() => {
    void handleCloseRequest()
  })

  unsubscribeFilesChanged = window.api.files.onChanged((event) => {
    void tabsStore.handleDiskChange(event)
  })

  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', handleStickyPointerDown, true)
  window.addEventListener('scroll', handleStickyScroll, true)
  window.addEventListener('resize', handleStickyScroll)

  try {
    const initial = await window.api.app.getInitialFiles()

    if (initial.length > 0) {
      await openPaths(initial)
    } else if (settings.restoreSession && settings.lastSession.tabs.length > 0) {
      const savedSession = copySession(settings.lastSession)
      await openPaths(savedSession.tabs)

      if (savedSession.active) {
        const active = tabs.find(
          (tab) =>
            tab.path &&
            tab.path.replace(/\//g, '\\').toLowerCase() ===
              savedSession.active!.replace(/\//g, '\\').toLowerCase()
        )
        if (active) activate(active.id)
      }
    }

    const drafts = await window.api.drafts.list()
    if (drafts.ok && drafts.data.length > 0) {
      await restoreDrafts(drafts.data)
      if (!activeId.value && tabs.length > 0) activate(tabs[0].id)
    }

    const intent: LaunchIntent | null = await window.api.app.getLaunchIntent()
    if (intent) {
      if (intent.dir) settingsStore.patch({ lastSaveDir: intent.dir })
      newTab(intent.kind)
    }
  } catch (error) {
    console.error('启动文件恢复失败', error)
  }
})

watch(
  () => settings.autoSave,
  (enabled) => setAutoSave(enabled),
  { immediate: true }
)

onBeforeUnmount(() => {
  unsubscribeOpenFiles?.()
  unsubscribeNewNote?.()
  unsubscribeClose?.()
  unsubscribeFilesChanged?.()
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('pointerdown', handleStickyPointerDown, true)
  window.removeEventListener('scroll', handleStickyScroll, true)
  window.removeEventListener('resize', handleStickyScroll)
})

watch(activeId, () => closeNoteSticker())

watch(
  activeTab,
  (tab) => {
    document.title = tab ? `${tab.name} — 行隙` : '行隙'
    if (tab?.path) addRecent(tab.path)
  },
  { immediate: true }
)

watch(
  () =>
    [
      tabs.map((tab) => tab.path).filter((path): path is string => path !== null),
      activeTab.value?.path ?? null
    ] as const,
  ([paths, active]) => {
    const next = sessionFromTabs(paths, active)
    if (!isSameSession(settings.lastSession, next)) {
      settingsStore.patch({ lastSession: next })
    }
  },
  { deep: true }
)

watch(
  themeDark,
  (dark) => {
    void window.api.window.setTheme(dark)
  },
  { immediate: true }
)
</script>

<template>
  <div
    class="app-shell"
    :class="{ 'is-dark': themeDark }"
    :style="{
      '--note-mark-color': settings.noteHighlightColor,
      '--note-fastener-color': settings.noteTapeColor,
      '--note-paper-color': settings.notePaperColor,
      '--note-mark-contrast': noteMarkContrast
    }"
    @dragover.prevent
    @drop.prevent="handleDrop"
  >
    <TitleBar
      :has-active-tab="hasActiveTab"
      :can-edit="canEdit"
      :show-edit="activeTab?.kind === 'markdown'"
      :is-editing="activeTab?.mode === 'edit'"
      @open="openFiles"
      @edit="handleEdit"
      @theme="openThemeMenu"
      @settings="openSettings"
      @menu="openMenu"
    />

    <TabBar
      v-if="tabs.length > 0"
      :tabs="tabs"
      :active-id="activeId"
      @activate="activate"
      @close="closeTab"
      @new-text="createDocument('text')"
      @menu="handleTabMenu"
      @reorder="reorderTab"
    />

    <ExternalChangeBanner
      v-if="activeTab?.externalChange"
      :tab="activeTab"
      @reload="reloadExternal"
      @keep="keepExternal"
    />

    <main class="workspace" @contextmenu.prevent="handleBlankContextMenu">
      <EmptyState
        v-if="!activeTab"
        :version="version"
        :recent="settings.recent"
        @open="openFiles"
        @open-recent="openRecent"
        @new-markdown="createDocument('markdown')"
        @new-text="createDocument('text')"
      />
      <div v-else class="viewer-pane">
        <button
          v-if="activeTab.synthetic === 'notesSummary'"
          class="summary-copy-btn"
          type="button"
          title="复制原文和笔记"
          @click="copySummaryNotes"
        >
          复制
        </button>
        <template v-if="activeTab.kind === 'markdown'">
          <SplitEditor
            v-if="activeTab.mode === 'edit' && !activeTab.readOnly && !activeTab.snapshot"
            :tab="activeTab"
            :theme-css="themeCss"
            :dark="themeDark"
            :font-size="settings.fontSize"
            :content-width="settings.contentWidth"
            :font-family="resolvedFontFamily"
            :split-ratio="settings.splitRatio"
            :active-note-id="openNote?.noteId ?? null"
            @update:content="handleContentUpdate"
            @save="saveActive"
            @exit="exitEdit"
            @update:split-ratio="(value) => settingsStore.patch({ splitRatio: value })"
            @open-link="handleOpenLink"
            @open-image="(src) => (lightboxSrc = src)"
            @notify="(message, type) => toastStore.push(message, type)"
            @request-note="handleRequestNote"
            @toggle-note="toggleNote"
          />
          <MarkdownPreview
            v-else
            :content="activeTab.content"
            :doc-path="activeTab.path ?? ''"
            :theme-css="themeCss"
            :dark="themeDark"
            :font-size="settings.fontSize"
            :content-width="settings.contentWidth"
            :font-family="resolvedFontFamily"
            :notes="activeTab.notes"
            :active-note-id="openNote?.noteId ?? null"
            @open-link="handleOpenLink"
            @open-image="(src) => (lightboxSrc = src)"
            @notify="(message, type) => toastStore.push(message, type)"
            @request-note="handleRequestNote"
            @toggle-note="toggleNote"
          />
        </template>
        <CodePane
          v-else
          :tab="activeTab"
          :dark="themeDark"
          :active-note-id="openNote?.noteId ?? null"
          @update:content="handleContentUpdate"
          @save="saveActive"
          @request-note="handleRequestNote"
          @toggle-note="toggleNote"
        />
      </div>
    </main>

    <StatusBar
      v-if="activeTab && (activeTab.mode === 'view' || activeTab.kind !== 'markdown')"
      :path="activeTab.path ?? activeTab.name"
      :encoding="activeTab.encoding"
      :chars="wordCount"
      :read-only="activeTab.readOnly"
      :last-saved-at="activeTab.lastSavedAt"
      :last-draft-saved-at="activeTab.lastDraftSavedAt"
      :untitled="activeTab.path === null"
    />

    <AppMenu
      v-if="menuOpen"
      :has-tab="hasActiveTab"
      :can-format="canFormat"
      :has-notes="hasNotes"
      :has-history="hasHistory"
      @new-markdown="createDocument('markdown')"
      @new-text="createDocument('text')"
      @open="openFiles(); menuOpen = false"
      @save="saveActive(); menuOpen = false"
      @save-as="saveActiveAs(); menuOpen = false"
      @history="openHistory"
      @notes-summary="openNotesSummary()"
      @notes-clear="clearAllNotes()"
      @format="menuOpen = false; handleFormat()"
      @theme="openThemeMenu"
      @settings="openSettings"
      @help="openHelp"
      @quit="menuOpen = false; handleCloseRequest()"
      @close="menuOpen = false"
    />

    <ShortcutsDialog v-if="helpOpen" @close="helpOpen = false" />

    <HistoryDialog
      v-if="historyOpen"
      :file-name="historyFileName"
      :versions="historyVersions"
      @close="historyOpen = false"
      @open="openHistoryVersion"
    />

    <ThemePopover
      v-if="themeMenuOpen"
      :themes="availableThemes"
      :selected-id="selectedThemeId"
      @select="selectTheme"
      @close="themeMenuOpen = false"
      @import-dir="importThemeDir"
      @import-css="importThemeCss"
      @open-folder="openThemeFolder"
      @reload="ensureThemesReloaded"
    />

    <SettingsDialog
      v-if="settingsOpen"
      :settings="settings"
      :themes="availableThemes"
      :selected-theme-id="selectedThemeId"
      :version="version"
      @reset-notes="resetNoteSettings"
      @refresh-integration="refreshIntegration"
      @close="closeSettings"
      @update="updateSettings"
      @select-theme="selectTheme"
      @import-dir="importThemeDir"
      @import-css="importThemeCss"
      @open-folder="openThemeFolder"
      @open-default-apps="openDefaultAppsSettings"
      @reset="resetSettings"
    />

    <ContextMenu
      v-if="contextMenu"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :items="contextMenu.items"
      @select="handleContextSelect"
      @close="contextMenu = null"
    />

    <NoteSticker
      v-if="stickyNote"
      :note="stickyNote.note"
      :anchor="stickyNote.state.anchor"
      :can-edit="stickyEditable"
      :paper-color="settings.notePaperColor"
      :fastener-color="settings.noteTapeColor"
      :fastener-style="settings.noteFastenerStyle"
      @edit="editNote(stickyNote.note.id, stickyNote.tab.id)"
      @delete="deleteNote(stickyNote.note.id, stickyNote.tab.id)"
    />

    <NotePopover
      v-if="noteDialog"
      :mode="noteDialog.mode"
      :note="noteDialog.note"
      @save="saveNote"
      @delete="noteDialog.noteId ? deleteNote(noteDialog.noteId, noteDialog.tabId) : undefined"
      @close="noteDialog = null"
    />

    <ToastStack />
    <ConfirmDialog />

    <Transition name="fade">
      <div v-if="lightboxSrc" class="lightbox" @click.self="closeLightbox">
        <img :src="lightboxSrc" alt="放大的图片" />
      </div>
    </Transition>
  </div>
</template>
