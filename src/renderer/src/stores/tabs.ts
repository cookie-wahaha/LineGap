import { computed, reactive, ref } from 'vue'
import {
  detectDocument,
  parseNotesBlock,
  serializeNotesBlock,
  type DocumentKind,
  type DocumentNote
} from '@shared/document'
import type {
  ApiError,
  ApiResult,
  DraftRecord,
  Encoding,
  Eol,
  FileChangeEvent,
  FileReadResult,
  SaveAsRequest,
  SaveAsResult,
  SaveFileRequest,
  SaveFileResult,
  SaveReason
} from '@shared/types'

export type TabMode = 'view' | 'edit'
export type CloseChoice = 'save' | 'keepDraft' | 'discard' | 'cancel'
export type ConflictChoice = 'overwrite' | 'reload' | 'cancel'

export interface Tab {
  id: string
  path: string | null
  name: string
  kind: DocumentKind
  language?: string
  content: string
  savedContent: string
  notes: DocumentNote[]
  savedNotes: DocumentNote[]
  encoding: Encoding
  eol: Eol
  mtimeMs: number
  readOnly: boolean
  readOnlyReason?: string
  mode: TabMode
  externalChange: boolean
  draftId: string
  lastSavedAt: number | null
  lastDraftSavedAt: number | null
  autoSavePaused: boolean
  notesError?: string
  rawNotesBlock?: string | null
  snapshot?: { sourcePath: string; savedAt: string }
  synthetic?: 'history' | 'notesSummary'
  summaryCopyText?: string
}

export interface TabsDeps {
  read(path: string): Promise<ApiResult<FileReadResult>>
  save(request: SaveFileRequest): Promise<ApiResult<SaveFileResult>>
  saveAs(request: SaveAsRequest): Promise<ApiResult<SaveAsResult | null>>
  askCloseDirty(tab: Tab): Promise<CloseChoice>
  askConflict(tab: Tab, error: ApiError): Promise<ConflictChoice>
  askRecreate(tab: Tab): Promise<boolean>
  saveDraft(draft: DraftRecord): Promise<void>
  removeDraft(key: string): Promise<void>
  getSaveDir(): string | null
  rememberSaveDir(dir: string): void
  notify(message: string, type?: 'info' | 'error'): void
}

function copyNotes(notes: DocumentNote[]): DocumentNote[] {
  return notes.map((note) => ({ ...note }))
}

function notesEqual(a: DocumentNote[], b: DocumentNote[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function fileKey(path: string): string {
  return path.replace(/\//g, '\\').toLowerCase()
}

function hashKey(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

export function draftKeyForPath(path: string): string {
  return `file-${hashKey(fileKey(path))}`
}

function newDraftKey(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `new-${random}`
}

function dirOf(path: string): string {
  const normalized = path.replace(/\//g, '\\')
  const index = normalized.lastIndexOf('\\')
  return index > 0 ? normalized.slice(0, index) : ''
}

export function createTabsStore(deps: TabsDeps) {
  const tabs = reactive<Tab[]>([])
  const activeId = ref<string | null>(null)
  const autoSaveEnabled = ref(true)
  const savingIds = new Set<string>()
  const suspendedIds = new Set<string>()
  const savePromises = new Map<string, Promise<boolean>>()
  const draftWrites = new Map<string, Promise<void>>()
  const autoSaveTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const draftTimers = new Map<string, ReturnType<typeof setTimeout>>()
  let nextId = 1

  const activeTab = computed(() => tabs.find((tab) => tab.id === activeId.value) ?? null)
  const dirtyTabs = computed(() => tabs.filter((tab) => isDirty(tab)))

  function isDirty(tab: Tab): boolean {
    if (tab.snapshot) return false
    return tab.content !== tab.savedContent || !notesEqual(tab.notes, tab.savedNotes)
  }

  function nextTabId(): string {
    return String(nextId++)
  }

  function baseTab(
    fields: Pick<
      Tab,
      | 'path'
      | 'name'
      | 'kind'
      | 'language'
      | 'content'
      | 'savedContent'
      | 'notes'
      | 'savedNotes'
      | 'encoding'
      | 'eol'
      | 'mtimeMs'
      | 'readOnly'
      | 'mode'
      | 'draftId'
    >
  ): Tab {
    return {
      id: nextTabId(),
      ...fields,
      readOnlyReason: undefined,
      externalChange: false,
      lastSavedAt: null,
      lastDraftSavedAt: null,
      autoSavePaused: false
    }
  }

  function createUntitledTab(kind: 'markdown' | 'text' = 'markdown'): Tab {
    const extension = kind === 'markdown' ? '.md' : '.txt'
    return baseTab({
      path: null,
      name: `未命名${extension}`,
      kind,
      content: '',
      savedContent: '',
      notes: [],
      savedNotes: [],
      encoding: 'utf8',
      eol: '\r\n',
      mtimeMs: 0,
      readOnly: false,
      mode: 'edit',
      draftId: newDraftKey()
    })
  }

  function buildTabFromRead(result: FileReadResult): Tab {
    const detected = detectDocument(result.path)
    const parsed = detected.kind === 'code'
      ? { body: result.content, notes: [] as DocumentNote[], rawBlock: null, parseError: undefined }
      : parseNotesBlock(result.content)

    if (parsed.parseError) {
      deps.notify(`“${result.name}”的笔记块无法解析，已保留原始内容`, 'error')
    }

    const tab = baseTab({
      path: result.path,
      name: result.name,
      kind: detected.kind,
      language: detected.language,
      content: parsed.body,
      savedContent: parsed.body,
      notes: copyNotes(parsed.notes),
      savedNotes: copyNotes(parsed.notes),
      encoding: result.encoding,
      eol: result.eol,
      mtimeMs: result.mtimeMs,
      readOnly: result.readOnly,
      mode:
        result.readOnly || detected.kind === 'markdown'
          ? result.readOnly
            ? 'view'
            : result.content.length === 0
              ? 'edit'
              : 'view'
          : 'edit',
      draftId: draftKeyForPath(result.path)
    })
    tab.notesError = parsed.parseError
    tab.rawNotesBlock = parsed.rawBlock
    return tab
  }

  function findTabByPath(path: string): Tab | undefined {
    return tabs.find((tab) => tab.path && fileKey(tab.path) === fileKey(path))
  }

  function findTabByDraftKey(key: string): Tab | undefined {
    return tabs.find((tab) => tab.draftId === key)
  }

  function addTab(tab: Tab, activate = true): void {
    tabs.push(tab)
    if (activate) activeId.value = tab.id
  }

  async function openPaths(paths: string[], activate = true): Promise<void> {
    for (const path of paths) {
      const existing = findTabByPath(path)
      if (existing) {
        if (activate) activeId.value = existing.id
        continue
      }

      const result = await deps.read(path)
      if (!result.ok) {
        deps.notify(`打开失败：${result.error.message}`, 'error')
        continue
      }

      addTab(buildTabFromRead(result.data), activate)
    }
  }

  function activate(id: string): void {
    if (tabs.some((tab) => tab.id === id)) {
      activeId.value = id
    }
  }

  function reorderTab(
    dragId: string,
    targetId: string,
    position: 'before' | 'after'
  ): void {
    if (dragId === targetId) return
    const from = tabs.findIndex((tab) => tab.id === dragId)
    if (from < 0) return
    if (!tabs.some((tab) => tab.id === targetId)) return

    const [moved] = tabs.splice(from, 1)
    const targetIndex = tabs.findIndex((tab) => tab.id === targetId)
    const insertAt = position === 'before' ? targetIndex : targetIndex + 1
    tabs.splice(insertAt, 0, moved)
  }

  function clearTimer(map: Map<string, ReturnType<typeof setTimeout>>, id: string): void {
    const timer = map.get(id)
    if (timer) {
      clearTimeout(timer)
      map.delete(id)
    }
  }

  function serializeForDisk(tab: Tab, content = tab.content, notes = tab.notes): string {
    if (tab.kind === 'code') return content
    return serializeNotesBlock(content, notes, tab.notesError ? tab.rawNotesBlock : null)
  }

  function draftPayload(tab: Tab): DraftRecord {
    return {
      key: tab.draftId,
      path: tab.path,
      name: tab.name,
      kind: tab.kind,
      language: tab.language,
      content: tab.content,
      notes: copyNotes(tab.notes),
      encoding: tab.encoding,
      eol: tab.eol,
      baseMtime: tab.mtimeMs,
      mode: tab.mode,
      updatedAt: new Date().toISOString()
    }
  }

  async function performWriteDraft(tab: Tab): Promise<void> {
    if (tab.snapshot) return
    if (!isDirty(tab) && tab.path !== null) {
      await deps.removeDraft(tab.draftId)
      tab.lastDraftSavedAt = Date.now()
      return
    }

    try {
      await deps.saveDraft(draftPayload(tab))
      tab.lastDraftSavedAt = Date.now()
    } catch (error) {
      deps.notify(`草稿保存失败：${(error as Error).message}`, 'error')
    }
  }

  async function writeDraft(tab: Tab): Promise<void> {
    const previous = draftWrites.get(tab.id)
    const next = (previous ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => performWriteDraft(tab))
    draftWrites.set(tab.id, next)

    try {
      await next
    } finally {
      if (draftWrites.get(tab.id) === next) draftWrites.delete(tab.id)
    }
  }

  function scheduleDraft(tab: Tab): void {
    if (tab.snapshot || suspendedIds.has(tab.id)) return
    clearTimer(draftTimers, tab.id)
    const timer = setTimeout(() => {
      draftTimers.delete(tab.id)
      void writeDraft(tab)
    }, 500)
    draftTimers.set(tab.id, timer)
  }

  function scheduleAutoSave(tab: Tab): void {
    clearTimer(autoSaveTimers, tab.id)
    if (
      !autoSaveEnabled.value ||
      !tab.path ||
      tab.readOnly ||
      tab.snapshot ||
      tab.autoSavePaused ||
      suspendedIds.has(tab.id) ||
      !isDirty(tab)
    ) {
      return
    }

    const timer = setTimeout(() => {
      autoSaveTimers.delete(tab.id)
      void saveTab(tab.id, { reason: 'auto', silent: true })
    }, 1500)
    autoSaveTimers.set(tab.id, timer)
  }

  function updateContent(
    id: string,
    content: string,
    options: { suppressAutoSave?: boolean } = {}
  ): void {
    const tab = tabs.find((item) => item.id === id)
    if (!tab || tab.snapshot) return
    tab.content = content

    if (options.suppressAutoSave) {
      clearTimer(autoSaveTimers, id)
    } else {
      scheduleAutoSave(tab)
    }
    scheduleDraft(tab)
  }

  function updateNotes(id: string, notes: DocumentNote[]): void {
    const tab = tabs.find((item) => item.id === id)
    if (!tab || tab.snapshot) return
    if (tab.notesError) {
      deps.notify('笔记块无法解析，请先修复文件末尾的笔记块再添加笔记', 'error')
      return
    }
    tab.notes = copyNotes(notes)
    scheduleAutoSave(tab)
    scheduleDraft(tab)
  }

  function applySaved(
    tab: Tab,
    content: string,
    notes: DocumentNote[],
    mtimeMs: number
  ): void {
    tab.savedContent = content
    tab.savedNotes = copyNotes(notes)
    tab.mtimeMs = mtimeMs
    tab.externalChange = false
    tab.autoSavePaused = false
    tab.lastSavedAt = Date.now()
  }

  async function retryPersist(
    tab: Tab,
    expectedMtimeMs: number
  ): Promise<ApiResult<SaveFileResult>> {
    return deps.save({
      path: tab.path!,
      content: serializeForDisk(tab),
      encoding: tab.encoding,
      eol: tab.eol,
      expectedMtimeMs,
      reason: 'manual'
    })
  }

  async function performSaveTab(
    id: string,
    options: { reason?: SaveReason; silent?: boolean } = {}
  ): Promise<boolean> {
    const tab = tabs.find((item) => item.id === id)
    if (!tab) return false
    if (tab.snapshot) return false
    if (tab.readOnly) {
      deps.notify(tab.readOnlyReason ?? '该文件以只读方式打开，无法保存', 'error')
      return false
    }
    if (!tab.path) return saveAsTab(id)
    if (!isDirty(tab)) {
      await deps.removeDraft(tab.draftId)
      return true
    }

    const reason = options.reason ?? 'manual'
    const contentToSave = tab.content
    const notesToSave = copyNotes(tab.notes)
    const payload = serializeForDisk(tab, contentToSave, notesToSave)
    savingIds.add(tab.id)

    try {
      const result = await deps.save({
        path: tab.path,
        content: payload,
        encoding: tab.encoding,
        eol: tab.eol,
        expectedMtimeMs: tab.mtimeMs,
        reason
      })

      if (result.ok) {
        applySaved(tab, contentToSave, notesToSave, result.data.mtimeMs)
        await deps.removeDraft(tab.draftId)
        if (isDirty(tab)) {
          scheduleDraft(tab)
          scheduleAutoSave(tab)
        }
        return true
      }

      if (result.error.code === 'conflict') {
        tab.externalChange = true
        tab.autoSavePaused = true

        if (options.silent || reason === 'auto') {
          deps.notify('文件已在磁盘上更新，自动保存已暂停', 'info')
          return false
        }

        const choice = await deps.askConflict(tab, result.error)
        if (choice === 'reload') {
          await reload(id)
          return false
        }
        if (choice === 'overwrite') {
          const retry = await retryPersist(tab, result.error.currentMtimeMs ?? 0)
          if (retry.ok) {
            applySaved(tab, tab.content, tab.notes, retry.data.mtimeMs)
            await deps.removeDraft(tab.draftId)
            return true
          }
          deps.notify(`保存失败：${retry.error.message}`, 'error')
          return false
        }
        return false
      }

      if (result.error.code === 'missing') {
        tab.autoSavePaused = true
        if (options.silent || reason === 'auto') {
          deps.notify('文件已被删除，自动保存已暂停', 'error')
          return false
        }
        const recreate = await deps.askRecreate(tab)
        if (!recreate) return false

        const retry = await deps.save({
          path: tab.path,
          content: serializeForDisk(tab),
          encoding: tab.encoding,
          eol: tab.eol,
          expectedMtimeMs: 0,
          allowRecreate: true,
          reason
        })
        if (retry.ok) {
          applySaved(tab, tab.content, tab.notes, retry.data.mtimeMs)
          await deps.removeDraft(tab.draftId)
          return true
        }
        deps.notify(`保存失败：${retry.error.message}`, 'error')
        return false
      }

      deps.notify(`保存失败：${result.error.message}`, 'error')
      return false
    } finally {
      savingIds.delete(tab.id)
    }
  }

  async function saveTab(
    id: string,
    options: { reason?: SaveReason; silent?: boolean } = {}
  ): Promise<boolean> {
    while (savePromises.has(id)) {
      await savePromises.get(id)?.catch(() => undefined)
    }

    const promise = performSaveTab(id, options)
    savePromises.set(id, promise)

    try {
      return await promise
    } finally {
      if (savePromises.get(id) === promise) savePromises.delete(id)
    }
  }

  async function saveAsTab(id: string): Promise<boolean> {
    const tab = tabs.find((item) => item.id === id)
    if (!tab || tab.snapshot) return false

    const targetEncoding = tab.readOnly ? 'utf8' : tab.encoding
    const result = await deps.saveAs({
      content: serializeForDisk(tab),
      encoding: targetEncoding,
      eol: tab.eol,
      suggestedName: tab.name,
      kind: tab.kind,
      defaultDir: tab.path ? dirOf(tab.path) : deps.getSaveDir(),
      reason: 'saveAs'
    })

    if (!result.ok) {
      deps.notify(`保存失败：${result.error.message}`, 'error')
      return false
    }
    if (!result.data) return false

    const existing = findTabByPath(result.data.path)
    if (existing && existing.id !== tab.id) {
      deps.notify('该文件已在另一个标签中打开，请先关闭那个标签再另存为', 'error')
      return false
    }

    const oldDraftId = tab.draftId
    const detected = detectDocument(result.data.path)
    tab.path = result.data.path
    tab.name = result.data.name
    tab.kind = detected.kind
    tab.language = detected.language
    tab.encoding = targetEncoding
    tab.mtimeMs = result.data.mtimeMs
    tab.savedContent = tab.content
    tab.savedNotes = copyNotes(tab.notes)
    tab.readOnly = false
    tab.readOnlyReason = undefined
    tab.synthetic = undefined
    tab.externalChange = false
    tab.autoSavePaused = false
    tab.lastSavedAt = Date.now()
    tab.draftId = draftKeyForPath(result.data.path)
    await deps.removeDraft(oldDraftId)
    await deps.removeDraft(tab.draftId)
    deps.rememberSaveDir(dirOf(result.data.path))
    return true
  }

  async function saveActiveAs(): Promise<boolean> {
    const tab = activeTab.value
    if (!tab) return false
    return saveAsTab(tab.id)
  }

  async function saveAllDirty(): Promise<boolean> {
    for (const tab of [...dirtyTabs.value]) {
      if (!(await saveTab(tab.id))) return false
    }
    return dirtyTabs.value.length === 0
  }

  async function reload(id: string): Promise<void> {
    const tab = tabs.find((item) => item.id === id)
    if (!tab || !tab.path) return

    const result = await deps.read(tab.path)
    if (!result.ok) {
      deps.notify(`重新加载失败：${result.error.message}`, 'error')
      return
    }

    const detected = detectDocument(result.data.path)
    const parsed = detected.kind === 'code'
      ? {
          body: result.data.content,
          notes: [] as DocumentNote[],
          rawBlock: null,
          parseError: undefined
        }
      : parseNotesBlock(result.data.content)

    tab.kind = detected.kind
    tab.language = detected.language
    tab.content = parsed.body
    tab.savedContent = parsed.body
    tab.notes = copyNotes(parsed.notes)
    tab.savedNotes = copyNotes(parsed.notes)
    tab.notesError = parsed.parseError
    tab.rawNotesBlock = parsed.rawBlock
    tab.encoding = result.data.encoding
    tab.eol = result.data.eol
    tab.mtimeMs = result.data.mtimeMs
    tab.readOnly = result.data.readOnly
    tab.readOnlyReason = result.data.readOnlyReason
    tab.externalChange = false
    tab.autoSavePaused = false
    if (parsed.parseError) {
      deps.notify(`“${tab.name}”的笔记块无法解析，已保留原始内容`, 'error')
    }
    await deps.removeDraft(tab.draftId)
  }

  async function restoreDrafts(drafts: DraftRecord[]): Promise<void> {
    for (const draft of drafts) {
      let tab = draft.path ? findTabByPath(draft.path) : findTabByDraftKey(draft.key)

      if (!tab && draft.path) {
        const result = await deps.read(draft.path)
        if (result.ok) {
          tab = buildTabFromRead(result.data)
          addTab(tab, false)
        } else {
          tab = baseTab({
            path: null,
            name: draft.name,
            kind: draft.kind,
            language: draft.language,
            content: draft.content,
            savedContent: '',
            notes: copyNotes(draft.notes),
            savedNotes: [],
            encoding: draft.encoding,
            eol: draft.eol,
            mtimeMs: 0,
            readOnly: false,
            mode: 'edit',
            draftId: draft.key
          })
          addTab(tab, false)
        }
      }

      if (!tab) {
        tab = baseTab({
          path: null,
          name: draft.name,
          kind: draft.kind,
          language: draft.language,
          content: draft.content,
          savedContent: '',
          notes: copyNotes(draft.notes),
          savedNotes: [],
          encoding: draft.encoding,
          eol: draft.eol,
          mtimeMs: 0,
          readOnly: false,
          mode: draft.mode,
          draftId: draft.key
        })
        addTab(tab, false)
      }

      tab.content = draft.content
      tab.notes = copyNotes(draft.notes)
      tab.mode = tab.readOnly ? 'view' : draft.mode
      tab.draftId = draft.key
      tab.lastDraftSavedAt = Date.now()
      tab.externalChange = Boolean(
        draft.path && tab.mtimeMs > 0 && Math.abs(tab.mtimeMs - draft.baseMtime) > 1
      )
      tab.autoSavePaused = tab.externalChange
    }
  }

  async function closeTab(id: string): Promise<void> {
    const tab = tabs.find((item) => item.id === id)
    if (!tab) return

    if (tab.snapshot || tab.synthetic) {
      removeTab(id)
      return
    }

    suspendedIds.add(id)
    clearTimer(autoSaveTimers, id)
    clearTimer(draftTimers, id)

    await savePromises.get(id)?.catch(() => undefined)
    await draftWrites.get(id)?.catch(() => undefined)

    if (isDirty(tab)) {
      if (autoSaveEnabled.value && tab.path && !tab.readOnly) {
        const saved = await saveTab(id, { reason: 'close' })
        if (!saved || isDirty(tab)) {
          suspendedIds.delete(id)
          scheduleDraft(tab)
          scheduleAutoSave(tab)
          return
        }
        removeTab(id)
        return
      }

      const choice = await deps.askCloseDirty(tab)

      if (choice === 'cancel') {
        suspendedIds.delete(id)
        scheduleDraft(tab)
        scheduleAutoSave(tab)
        return
      }

      if (choice === 'keepDraft') {
        await writeDraft(tab)
        removeTab(id)
        return
      }

      if (choice === 'save') {
        const saved = await saveTab(id, { reason: 'close' })
        if (!saved || isDirty(tab)) {
          suspendedIds.delete(id)
          scheduleDraft(tab)
          scheduleAutoSave(tab)
          return
        }
      } else {
        await deps.removeDraft(tab.draftId)
      }
    } else {
      await deps.removeDraft(tab.draftId)
    }

    removeTab(id)
  }

  function removeTab(id: string): void {
    const index = tabs.findIndex((tab) => tab.id === id)
    if (index < 0) return
    clearTimer(autoSaveTimers, id)
    clearTimer(draftTimers, id)
    suspendedIds.delete(id)
    tabs.splice(index, 1)

    if (activeId.value === id) {
      const next = tabs[Math.min(index, tabs.length - 1)]
      activeId.value = next?.id ?? null
    }
  }

  function setMode(id: string, mode: TabMode): void {
    const tab = tabs.find((item) => item.id === id)
    if (!tab) return
    if (mode === 'edit' && (tab.readOnly || tab.snapshot)) return
    tab.mode = mode
    scheduleDraft(tab)
  }

  function setExternalChange(id: string, changed: boolean): void {
    const tab = tabs.find((item) => item.id === id)
    if (tab) tab.externalChange = changed
  }

  async function handleDiskChange(event: FileChangeEvent): Promise<void> {
    const tab = findTabByPath(event.path)
    if (!tab || tab.snapshot) return
    if (savingIds.has(tab.id)) return

    if (event.event === 'unlink') {
      tab.externalChange = true
      tab.autoSavePaused = true
      deps.notify(`“${tab.name}”已被删除或移动`, 'error')
      return
    }

    if (Math.abs(event.mtimeMs - tab.mtimeMs) <= 1) return

    if (!isDirty(tab)) {
      await reload(tab.id)
      deps.notify('文件已在磁盘更新，已重新加载')
      return
    }

    tab.externalChange = true
    tab.autoSavePaused = true
    deps.notify(`“${tab.name}”在磁盘上已更新，自动保存已暂停`, 'info')
  }

  function setAutoSave(enabled: boolean): void {
    autoSaveEnabled.value = enabled
    if (!enabled) {
      for (const timer of autoSaveTimers.values()) clearTimeout(timer)
      autoSaveTimers.clear()
      return
    }

    for (const tab of tabs) scheduleAutoSave(tab)
  }

  async function flushDrafts(): Promise<void> {
    for (const timer of draftTimers.values()) clearTimeout(timer)
    draftTimers.clear()

    for (const tab of tabs) {
      if (tab.snapshot) continue
      if (isDirty(tab) || tab.path === null) {
        await writeDraft(tab)
      }
    }
  }

  function newTab(kind: 'markdown' | 'text' = 'markdown'): Tab {
    const tab = createUntitledTab(kind)
    addTab(tab)
    scheduleDraft(tab)
    return tab
  }

  function openHistorySnapshot(args: {
    sourcePath: string
    name: string
    savedAt: string
    content: string
    encoding: Encoding
    eol: Eol
  }): Tab {
    const detected = detectDocument(args.sourcePath)
    const parsed = detected.kind === 'code'
      ? {
          body: args.content,
          notes: [] as DocumentNote[],
          rawBlock: null,
          parseError: undefined
        }
      : parseNotesBlock(args.content)

    const time = new Date(args.savedAt)
    const pad = (value: number): string => String(value).padStart(2, '0')
    const stamp = Number.isNaN(time.getTime())
      ? args.savedAt
      : `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(
          time.getHours()
        )}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
    const tab = baseTab({
      path: null,
      name: `${args.name} · ${stamp}`,
      kind: detected.kind,
      language: detected.language,
      content: parsed.body,
      savedContent: parsed.body,
      notes: copyNotes(parsed.notes),
      savedNotes: copyNotes(parsed.notes),
      encoding: args.encoding,
      eol: args.eol,
      mtimeMs: 0,
      readOnly: true,
      mode: 'view',
      draftId: ''
    })
    tab.readOnlyReason = '历史版本，只读'
    tab.snapshot = { sourcePath: args.sourcePath, savedAt: args.savedAt }
    addTab(tab)
    return tab
  }

  function openSummaryTab(name: string, content: string, copyText = ''): Tab {
    const tab = baseTab({
      path: null,
      name,
      kind: 'markdown',
      content,
      savedContent: content,
      notes: [],
      savedNotes: [],
      encoding: 'utf8',
      eol: '\r\n',
      mtimeMs: 0,
      readOnly: true,
      mode: 'view',
      draftId: ''
    })
    tab.readOnlyReason = '笔记归档，只读'
    tab.synthetic = 'notesSummary'
    tab.summaryCopyText = copyText
    addTab(tab)
    return tab
  }

  return {
    tabs,
    activeId,
    activeTab,
    dirtyTabs,
    isDirty,
    openPaths,
    newTab,
    activate,
    reorderTab,
    closeTab,
    removeTab,
    updateContent,
    updateNotes,
    saveTab,
    saveAsTab,
    saveActiveAs,
    saveAllDirty,
    reload,
    restoreDrafts,
    handleDiskChange,
    setMode,
    setExternalChange,
    setAutoSave,
    flushDrafts,
    openHistorySnapshot,
    openSummaryTab
  }
}

export type TabsStore = ReturnType<typeof createTabsStore>
