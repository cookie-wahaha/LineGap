import { describe, expect, it } from 'vitest'
import type { DocumentNote } from '@shared/document'
import {
  buildNotesCopyText,
  buildNotesSummary,
  createNote,
  locateNote,
  locateNotes,
  selectionFromContent
} from '../../src/renderer/src/lib/notes'

function note(overrides: Partial<DocumentNote> = {}): DocumentNote {
  return {
    id: 'n1',
    quote: '重点',
    prefix: '',
    suffix: '',
    note: '想法',
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
    ...overrides
  }
}

describe('notes', () => {
  it('生成引用上下文', () => {
    const content = '第一段，重点是离线可用。'
    expect(selectionFromContent(content, '重点')).toEqual({
      quote: '重点',
      prefix: '第一段，',
      suffix: '是离线可用。'
    })
  })

  it('使用上下文选择重复出现的正确位置', () => {
    const content = '重点在第一处。\n\n这里有第二处重点。'
    const located = locateNote(content, note({ prefix: '这里有第二处', suffix: '。' }))
    expect(located).toEqual({ start: content.lastIndexOf('重点'), end: content.lastIndexOf('重点') + 2 })
  })

  it('找不到引用时返回 null', () => {
    expect(locateNote('内容', note())).toBeNull()
  })

  it('CRLF 内容里的多行引用返回原文偏移', () => {
    const content = '开头\r\n引用第一行\r\n引用第二行\r\n结尾'
    const located = locateNote(content, note({ quote: '引用第一行\n引用第二行' }))
    expect(located).not.toBeNull()
    expect(content.slice(located!.start, located!.end)).toBe('引用第一行\r\n引用第二行')
  })

  it('重叠的笔记只保留先出现的一条', () => {
    const ranges = locateNotes('重点是重点', [
      note({ id: 'a', quote: '重点是' }),
      note({ id: 'b', quote: '是重点' })
    ])
    expect(ranges).toHaveLength(1)
    expect(ranges[0].note.id).toBe('a')
  })

  it('创建笔记时保留选区和时间', () => {
    const created = createNote(
      { quote: '原文', prefix: '前', suffix: '后' },
      '  我的笔记  '
    )
    expect(created.quote).toBe('原文')
    expect(created.note).toBe('我的笔记')
    expect(created.id).toBeTruthy()
    expect(created.createdAt).toBe(created.updatedAt)
  })

  it('复制文本只包含原文和笔记，不含时间', () => {
    const text = buildNotesCopyText([
      note({ quote: '原文一', note: '想法一' }),
      note({ quote: '原文二\n第二行', note: '想法二' })
    ])
    expect(text).toBe('原文一\n\n想法一\n\n---\n\n原文二\n第二行\n\n想法二')
    expect(text).not.toContain('2026')
  })

  it('生成可读的笔记归档', () => {
    const summary = buildNotesSummary('a.md', [
      note({ quote: '第一行\n第二行', note: '我的想法' })
    ])
    expect(summary).toContain('# 笔记归档 · a.md')
    expect(summary).toContain('> 第一行\n> 第二行')
    expect(summary).toContain('我的想法')
  })
})
