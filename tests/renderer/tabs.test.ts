import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ApiResult,
  DraftRecord,
  FileReadResult,
  SaveAsResult,
  SaveFileRequest,
  SaveFileResult
} from '@shared/types'
import {
  createTabsStore,
  draftKeyForPath,
  type TabsDeps
} from '@renderer/stores/tabs'

function readResult(path: string, content?: string, mtimeMs = 1): FileReadResult {
  const name = path.split(/[\\/]/).pop() ?? path
  return {
    path,
    name,
    content: content ?? `# ${name}`,
    encoding: 'utf8',
    eol: '\n',
    mtimeMs,
    readOnly: false
  }
}

function okRead(path: string, content?: string, mtimeMs = 1): ApiResult<FileReadResult> {
  return { ok: true, data: readResult(path, content, mtimeMs) }
}

function createDeps(overrides: Partial<TabsDeps> = {}): TabsDeps {
  return {
    read: async (path) => okRead(path),
    save: async () => ({ ok: true, data: { mtimeMs: 2 } }),
    saveAs: async (request) => ({
      ok: true,
      data: {
        path: `C:\\docs\\saved.${request.kind === 'markdown' ? 'md' : 'txt'}`,
        name: `saved.${request.kind === 'markdown' ? 'md' : 'txt'}`,
        mtimeMs: 3
      }
    }),
    askCloseDirty: async () => 'discard',
    askConflict: async () => 'cancel',
    askRecreate: async () => false,
    saveDraft: vi.fn(async () => undefined),
    removeDraft: vi.fn(async () => undefined),
    getSaveDir: () => null,
    rememberSaveDir: vi.fn(),
    notify: vi.fn(),
    ...overrides
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('tabs store', () => {
  it('打开文件并激活，自动识别 Markdown', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md', 'C:\\docs\\b.md'])
    expect(store.tabs.map((tab) => tab.name)).toEqual(['a.md', 'b.md'])
    expect(store.tabs[0].kind).toBe('markdown')
    expect(store.tabs.every((tab) => tab.mode === 'view')).toBe(true)
    expect(store.activeTab.value?.name).toBe('b.md')
  })

  it('纯文本和代码直接进入编辑，不要求查看/编辑切换', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.txt', 'C:\\docs\\A.java'])
    expect(store.tabs.map((tab) => tab.mode)).toEqual(['edit', 'edit'])
  })

  it('同一路径只打开一次（不区分大小写/斜杠）', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    await store.openPaths(['c:/docs/A.md'])
    expect(store.tabs).toHaveLength(1)
    expect(store.activeTab.value?.path).toBe('C:\\docs\\a.md')
  })

  it('读取失败不添加标签并提示', async () => {
    const notify = vi.fn()
    const store = createTabsStore(
      createDeps({
        read: async () => ({
          ok: false,
          error: { code: 'notfound', message: '文件不存在' }
        }),
        notify
      })
    )
    await store.openPaths(['C:\\docs\\missing.md'])
    expect(store.tabs).toHaveLength(0)
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('文件不存在'), 'error')
  })

  it('内容变化后标记为未保存', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    const tab = store.tabs[0]
    expect(store.isDirty(tab)).toBe(false)
    store.updateContent(tab.id, '# 修改')
    expect(store.tabs[0].content).toBe('# 修改')
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('便签变化后也标记为未保存', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateNotes(store.tabs[0].id, [
      {
        id: 'n1',
        quote: '标题',
        prefix: '',
        suffix: '',
        note: '想法',
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z'
      }
    ])
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('新建未命名笔记进入编辑模式', () => {
    const store = createTabsStore(createDeps())
    const tab = store.newTab('text')
    expect(tab.path).toBeNull()
    expect(tab.kind).toBe('text')
    expect(tab.name).toBe('未命名.txt')
    expect(tab.mode).toBe('edit')
    expect(store.dirtyTabs.value).toHaveLength(0)
  })

  it('未命名笔记保存时走另存为', async () => {
    const saveAs = vi.fn(async (): Promise<ApiResult<SaveAsResult | null>> => ({
      ok: true,
      data: { path: 'C:\\docs\\note.md', name: 'note.md', mtimeMs: 9 }
    }))
    const removeDraft = vi.fn(async () => undefined)
    const store = createTabsStore(
      createDeps({ saveAs, removeDraft })
    )
    const tab = store.newTab('markdown')
    const oldDraft = tab.draftId
    store.updateContent(tab.id, '# 新笔记')
    expect(await store.saveTab(tab.id)).toBe(true)
    expect(saveAs).toHaveBeenCalledOnce()
    expect(store.tabs[0].path).toBe('C:\\docs\\note.md')
    expect(store.tabs[0].name).toBe('note.md')
    expect(store.isDirty(store.tabs[0])).toBe(false)
    expect(removeDraft).toHaveBeenCalledWith(oldDraft)
    expect(removeDraft).toHaveBeenCalledWith(draftKeyForPath('C:\\docs\\note.md'))
  })

  it('格式化内容不会触发自动保存', async () => {
    vi.useFakeTimers()
    const save = vi.fn(async (_request: SaveFileRequest) => ({
      ok: true as const,
      data: { mtimeMs: 2 }
    }))
    const store = createTabsStore(createDeps({ save }))
    store.setAutoSave(true)
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'formatted', { suppressAutoSave: true })
    await vi.advanceTimersByTimeAsync(4000)
    expect(save).not.toHaveBeenCalled()
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('笔记块损坏时保留原始块，不覆盖', async () => {
    const content = '正文\n\n<!-- linegap-notes\n{oops\n-->'
    const save = vi.fn(async (_request: SaveFileRequest) => ({
      ok: true as const,
      data: { mtimeMs: 2 }
    }))
    const store = createTabsStore(
      createDeps({
        read: async (path) => okRead(path, content),
        save
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    expect(store.tabs[0].content).toBe('正文')
    expect(store.tabs[0].notesError).toBeTruthy()
    store.updateContent(store.tabs[0].id, '修改后的正文')
    expect(await store.saveTab(store.tabs[0].id)).toBe(true)
    expect(save.mock.calls[0][0].content).toContain('{oops')
    expect(save.mock.calls[0][0].content).toContain('修改后的正文')
  })

  it('笔记块损坏时拒绝添加新笔记', async () => {
    const notify = vi.fn()
    const store = createTabsStore(
      createDeps({
        read: async (path) => okRead(path, '正文\n\n<!-- linegap-notes\n{oops\n-->'),
        notify
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateNotes(store.tabs[0].id, [
      {
        id: 'n1',
        quote: '正文',
        prefix: '',
        suffix: '',
        note: '新笔记',
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z'
      }
    ])
    expect(store.tabs[0].notes).toHaveLength(0)
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('无法解析'), 'error')
  })

  it('归档标签可以另存为普通文件', async () => {
    const saveAs = vi.fn(async (): Promise<ApiResult<SaveAsResult | null>> => ({
      ok: true,
      data: { path: 'C:\\docs\\归档.md', name: '归档.md', mtimeMs: 8 }
    }))
    const store = createTabsStore(createDeps({ saveAs }))
    const tab = store.openSummaryTab('a.md · 笔记归档', '# 笔记归档')
    expect(tab.readOnly).toBe(true)
    expect(await store.saveAsTab(tab.id)).toBe(true)
    expect(tab.path).toBe('C:\\docs\\归档.md')
    expect(tab.readOnly).toBe(false)
    expect(tab.synthetic).toBeUndefined()
  })

  it('另存为不会接管另一个标签已打开的文件', async () => {
    const saveAs = vi.fn(async (): Promise<ApiResult<SaveAsResult | null>> => ({
      ok: true,
      data: { path: 'C:\\docs\\a.md', name: 'a.md', mtimeMs: 8 }
    }))
    const store = createTabsStore(createDeps({ saveAs }))
    await store.openPaths(['C:\\docs\\a.md'])
    const other = store.newTab('text')
    store.updateContent(other.id, '草稿')
    expect(await store.saveAsTab(other.id)).toBe(false)
    expect(other.path).toBeNull()
  })

  it('自动保存 1.5 秒后触发', async () => {
    vi.useFakeTimers()
    const save = vi.fn(async (request: SaveFileRequest) => ({
      ok: true as const,
      data: { mtimeMs: 2 }
    }))
    const store = createTabsStore(createDeps({ save }))
    store.setAutoSave(true)
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')

    await vi.advanceTimersByTimeAsync(1400)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(save).toHaveBeenCalledOnce()
    expect(store.isDirty(store.tabs[0])).toBe(false)
  })

  it('草稿在输入后保存', async () => {
    vi.useFakeTimers()
    const saveDraft = vi.fn(async (_draft: DraftRecord) => undefined)
    const store = createTabsStore(createDeps({ saveDraft }))
    const tab = store.newTab('text')
    store.updateContent(tab.id, '草稿内容')
    await vi.advanceTimersByTimeAsync(600)
    expect(saveDraft).toHaveBeenCalledOnce()
    expect(saveDraft.mock.calls[0][0]).toMatchObject({
      path: null,
      content: '草稿内容',
      kind: 'text'
    })
  })

  it('关闭干净标签立即移除', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md', 'C:\\docs\\b.md'])
    await store.closeTab(store.activeTab.value!.id)
    expect(store.tabs.map((tab) => tab.name)).toEqual(['a.md'])
    expect(store.activeTab.value?.name).toBe('a.md')
  })

  it('关闭未保存标签时尊重取消', async () => {
    const askCloseDirty = vi.fn(async () => 'cancel' as const)
    const store = createTabsStore(createDeps({ askCloseDirty }))
    store.setAutoSave(false)
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')
    await store.closeTab(store.tabs[0].id)
    expect(store.tabs).toHaveLength(1)
    expect(askCloseDirty).toHaveBeenCalledOnce()
  })

  it('关闭提示期间不会触发草稿或自动保存', async () => {
    vi.useFakeTimers()
    const saveDraft = vi.fn(async (_draft: DraftRecord) => undefined)
    let resolveChoice!: (value: 'discard') => void
    const askCloseDirty = vi.fn(
      () =>
        new Promise<'discard'>((resolve) => {
          resolveChoice = resolve
        })
    )
    const store = createTabsStore(
      createDeps({ askCloseDirty, saveDraft, removeDraft: vi.fn(async () => undefined) })
    )
    store.setAutoSave(false)
    await store.openPaths(['C:\\docs\\a.md'])
    const tabId = store.tabs[0].id
    store.updateContent(tabId, 'changed')

    const closing = store.closeTab(tabId)
    await vi.advanceTimersByTimeAsync(3000)
    expect(saveDraft).not.toHaveBeenCalled()

    resolveChoice('discard')
    await closing
    expect(store.tabs).toHaveLength(0)
    expect(saveDraft).not.toHaveBeenCalled()
  })

  it('确认放弃后关闭未保存标签并删除草稿', async () => {
    const removeDraft = vi.fn(async () => undefined)
    const store = createTabsStore(
      createDeps({ askCloseDirty: async () => 'discard', removeDraft })
    )
    store.setAutoSave(false)
    await store.openPaths(['C:\\docs\\a.md'])
    const tabId = store.tabs[0].id
    store.updateContent(tabId, 'changed')
    await store.closeTab(tabId)
    expect(store.tabs).toHaveLength(0)
    expect(removeDraft).toHaveBeenCalled()
    expect(store.activeId.value).toBeNull()
  })

  it('关闭时选择保存，保存成功后关闭', async () => {
    const save = vi.fn(async (_request: SaveFileRequest) => ({
      ok: true as const,
      data: { mtimeMs: 2 }
    }))
    const store = createTabsStore(
      createDeps({ save, askCloseDirty: async () => 'save' })
    )
    store.setAutoSave(false)
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')
    await store.closeTab(store.tabs[0].id)
    expect(save).toHaveBeenCalledOnce()
    expect(store.tabs).toHaveLength(0)
  })

  it('自动保存开启时关闭脏标签直接保存，不弹确认', async () => {
    const save = vi.fn(async (_request: SaveFileRequest) => ({
      ok: true as const,
      data: { mtimeMs: 3 }
    }))
    const askCloseDirty = vi.fn(async () => 'cancel' as const)
    const store = createTabsStore(createDeps({ save, askCloseDirty }))
    await store.openPaths(['C:\\docs\\a.md'])
    const tabId = store.tabs[0].id
    store.updateContent(tabId, 'changed')
    await store.closeTab(tabId)
    expect(save).toHaveBeenCalledOnce()
    expect(askCloseDirty).not.toHaveBeenCalled()
    expect(store.tabs).toHaveLength(0)
  })

  it('保存成功更新 savedContent 与 mtime', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, '# 新内容')
    expect(await store.saveTab(store.tabs[0].id)).toBe(true)
    expect(store.tabs[0].savedContent).toBe('# 新内容')
    expect(store.tabs[0].mtimeMs).toBe(2)
    expect(store.isDirty(store.tabs[0])).toBe(false)
  })

  it('保存失败保留 dirty 并提示', async () => {
    const notify = vi.fn()
    const store = createTabsStore(
      createDeps({
        save: async () => ({ ok: false, error: { code: 'io', message: '磁盘错误' } }),
        notify
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')
    expect(await store.saveTab(store.tabs[0].id)).toBe(false)
    expect(store.isDirty(store.tabs[0])).toBe(true)
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('磁盘错误'), 'error')
  })

  it('保存过程中继续输入时，只把保存时的内容记为已保存', async () => {
    let resolveSave!: (value: ApiResult<SaveFileResult>) => void
    const save = vi.fn(
      () =>
        new Promise<ApiResult<SaveFileResult>>((resolve) => {
          resolveSave = resolve
        })
    )
    const store = createTabsStore(createDeps({ save }))
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'first')
    const pending = store.saveTab(store.tabs[0].id)
    store.updateContent(store.tabs[0].id, 'second')

    resolveSave({ ok: true, data: { mtimeMs: 5 } })
    expect(await pending).toBe(true)
    expect(store.tabs[0].savedContent).toBe('first')
    expect(store.tabs[0].content).toBe('second')
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('mtime 冲突时选择覆盖会用新 mtime 重试', async () => {
    const save = vi
      .fn<(request: SaveFileRequest) => Promise<ApiResult<SaveFileResult>>>()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'conflict', message: '冲突', currentMtimeMs: 123 }
      })
      .mockResolvedValueOnce({ ok: true, data: { mtimeMs: 200 } })
    const askConflict = vi.fn(async () => 'overwrite' as const)

    const store = createTabsStore(createDeps({ save, askConflict }))
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')

    expect(await store.saveTab(store.tabs[0].id)).toBe(true)
    expect(save).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ expectedMtimeMs: 123, content: 'changed' })
    )
    expect(store.isDirty(store.tabs[0])).toBe(false)
    expect(store.tabs[0].externalChange).toBe(false)
  })

  it('冲突时选择重新加载会丢弃当前修改', async () => {
    let reads = 0
    const store = createTabsStore(
      createDeps({
        read: async (path) => {
          reads += 1
          return okRead(path, reads === 1 ? '# 原内容' : '# 磁盘新内容', reads)
        },
        save: async () => ({
          ok: false,
          error: { code: 'conflict', message: '冲突', currentMtimeMs: 9 }
        }),
        askConflict: async () => 'reload'
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')

    expect(await store.saveTab(store.tabs[0].id)).toBe(false)
    expect(store.tabs[0].content).toBe('# 磁盘新内容')
    expect(store.isDirty(store.tabs[0])).toBe(false)
  })

  it('冲突时取消则保留 dirty', async () => {
    const store = createTabsStore(
      createDeps({
        save: async () => ({
          ok: false,
          error: { code: 'conflict', message: '冲突', currentMtimeMs: 9 }
        }),
        askConflict: async () => 'cancel'
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')

    expect(await store.saveTab(store.tabs[0].id)).toBe(false)
    expect(store.tabs[0].content).toBe('changed')
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('文件被删除后确认重建才写入', async () => {
    const save = vi
      .fn<(request: SaveFileRequest) => Promise<ApiResult<SaveFileResult>>>()
      .mockResolvedValueOnce({ ok: false, error: { code: 'missing', message: '丢失' } })
      .mockResolvedValueOnce({ ok: true, data: { mtimeMs: 8 } })
    const askRecreate = vi.fn(async () => true)
    const store = createTabsStore(createDeps({ save, askRecreate }))
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')

    expect(await store.saveTab(store.tabs[0].id)).toBe(true)
    expect(save).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ allowRecreate: true, expectedMtimeMs: 0 })
    )
  })

  it('模式只作用于指定标签，新文件默认查看', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md', 'C:\\docs\\b.md'])
    expect(store.tabs.every((tab) => tab.mode === 'view')).toBe(true)
    store.setMode(store.tabs[0].id, 'edit')
    expect(store.tabs[0].mode).toBe('edit')
    expect(store.tabs[1].mode).toBe('view')
  })

  it('重新加载替换内容并清除 dirty', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')
    await store.reload(store.tabs[0].id)
    expect(store.tabs[0].content).toBe('# a.md')
    expect(store.isDirty(store.tabs[0])).toBe(false)
  })

  it('干净标签收到磁盘更新时自动重载', async () => {
    let reads = 0
    const notify = vi.fn()
    const store = createTabsStore(
      createDeps({
        read: async (path) => {
          reads += 1
          return okRead(path, reads === 1 ? 'old' : 'new', reads)
        },
        notify
      })
    )
    await store.openPaths(['C:\\docs\\a.md'])
    await store.handleDiskChange({ path: 'C:\\docs\\a.md', mtimeMs: 9, event: 'change' })
    expect(store.tabs[0].content).toBe('new')
    expect(store.isDirty(store.tabs[0])).toBe(false)
    expect(notify).toHaveBeenCalled()
  })

  it('未保存标签收到磁盘更新时只标记冲突', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'mine')
    await store.handleDiskChange({ path: 'C:\\docs\\a.md', mtimeMs: 9, event: 'change' })
    expect(store.tabs[0].content).toBe('mine')
    expect(store.tabs[0].externalChange).toBe(true)
  })

  it('mtime 相同的磁盘事件被忽略', async () => {
    const read = vi.fn(async (path: string) => okRead(path))
    const store = createTabsStore(createDeps({ read }))
    await store.openPaths(['C:\\docs\\a.md'])
    await store.handleDiskChange({ path: 'C:\\docs\\a.md', mtimeMs: 1, event: 'change' })
    expect(read).toHaveBeenCalledOnce()
  })

  it('保存进行中忽略自身触发的磁盘事件', async () => {
    let resolveSave!: (value: ApiResult<SaveFileResult>) => void
    const save = vi.fn(
      () =>
        new Promise<ApiResult<SaveFileResult>>((resolve) => {
          resolveSave = resolve
        })
    )
    const store = createTabsStore(createDeps({ save }))
    await store.openPaths(['C:\\docs\\a.md'])
    store.updateContent(store.tabs[0].id, 'changed')
    const pending = store.saveTab(store.tabs[0].id)
    await store.handleDiskChange({ path: 'C:\\docs\\a.md', mtimeMs: 9, event: 'change' })
    expect(store.tabs[0].externalChange).toBe(false)

    resolveSave({ ok: true, data: { mtimeMs: 2 } })
    await pending
  })

  it('文件被删除时标记冲突', async () => {
    const notify = vi.fn()
    const store = createTabsStore(createDeps({ notify }))
    await store.openPaths(['C:\\docs\\a.md'])
    await store.handleDiskChange({ path: 'C:\\docs\\a.md', mtimeMs: 0, event: 'unlink' })
    expect(store.tabs[0].externalChange).toBe(true)
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('删除'), 'error')
  })

  it('恢复草稿后标签保持未保存状态', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md'])
    await store.restoreDrafts([
      {
        key: store.tabs[0].draftId,
        path: 'C:\\docs\\a.md',
        name: 'a.md',
        kind: 'markdown',
        content: '# 恢复的草稿',
        notes: [],
        encoding: 'utf8',
        eol: '\n',
        baseMtime: 1,
        mode: 'edit',
        updatedAt: '2026-12-14T00:00:00.000Z'
      }
    ])
    expect(store.tabs[0].content).toBe('# 恢复的草稿')
    expect(store.tabs[0].mode).toBe('edit')
    expect(store.isDirty(store.tabs[0])).toBe(true)
  })

  it('可以拖动调整标签顺序', async () => {
    const store = createTabsStore(createDeps())
    await store.openPaths(['C:\\docs\\a.md', 'C:\\docs\\b.md', 'C:\\docs\\c.md'])
    const [a, b, c] = store.tabs
    store.reorderTab(c.id, a.id, 'before')
    expect(store.tabs.map((tab) => tab.name)).toEqual(['c.md', 'a.md', 'b.md'])
    store.reorderTab(c.id, b.id, 'after')
    expect(store.tabs.map((tab) => tab.name)).toEqual(['a.md', 'b.md', 'c.md'])
    store.reorderTab(a.id, c.id, 'after')
    expect(store.tabs.map((tab) => tab.name)).toEqual(['b.md', 'c.md', 'a.md'])
    store.reorderTab(b.id, c.id, 'before')
    expect(store.tabs.map((tab) => tab.name)).toEqual(['b.md', 'c.md', 'a.md'])
  })
})
