import { describe, expect, it } from 'vitest'
import {
  detectDocument,
  parseNotesBlock,
  serializeNotesBlock,
  type DocumentNote
} from '@shared/document'

const note: DocumentNote = {
  id: 'n1',
  quote: '选中文字',
  prefix: '前面',
  suffix: '后面',
  note: '我的笔记',
  createdAt: '2026-12-14T10:00:00.000Z',
  updatedAt: '2026-12-14T10:00:00.000Z'
}

describe('detectDocument', () => {
  it('识别 Markdown', () => {
    expect(detectDocument('C:\\docs\\README.md')).toEqual({ kind: 'markdown' })
    expect(detectDocument('a.markdown').kind).toBe('markdown')
  })

  it('识别纯文本', () => {
    expect(detectDocument('notes.txt')).toEqual({ kind: 'text' })
    expect(detectDocument('unknown.xyz')).toEqual({ kind: 'text' })
  })

  it('识别代码及语言', () => {
    expect(detectDocument('Main.java')).toEqual({ kind: 'code', language: 'java' })
    expect(detectDocument('query.sql')).toEqual({ kind: 'code', language: 'sql' })
    expect(detectDocument('main.py')).toEqual({ kind: 'code', language: 'python' })
    expect(detectDocument('a.tsx')).toEqual({ kind: 'code', language: 'typescript' })
  })
})

describe('notes block', () => {
  it('没有块时原样返回', () => {
    expect(parseNotesBlock('# 标题\n')).toEqual({
      body: '# 标题\n',
      notes: [],
      hasBlock: false,
      rawBlock: null
    })
  })

  it('解析正文和便签', () => {
    const content = `# 标题\n\n正文。\n\n<!-- linegap-notes\n${JSON.stringify({
      version: 1,
      notes: [note]
    })}\n-->\n`
    const parsed = parseNotesBlock(content)
    expect(parsed.body).toBe('# 标题\n\n正文。')
    expect(parsed.hasBlock).toBe(true)
    expect(parsed.notes).toEqual([note])
  })

  it('坏 JSON 不丢正文，并保留原始块', () => {
    const content = '正文\n\n<!-- linegap-notes\n{oops\n-->'
    const parsed = parseNotesBlock(content)
    expect(parsed.body).toBe('正文')
    expect(parsed.notes).toEqual([])
    expect(parsed.parseError).toBeTruthy()
    expect(parsed.rawBlock).toContain('linegap-notes')
    expect(serializeNotesBlock(parsed.body, parsed.notes, parsed.rawBlock)).toContain('{oops')
  })

  it('序列化后可以再解析', () => {
    const content = serializeNotesBlock('# 标题\n\n正文', [note])
    expect(content).toContain('<!-- linegap-notes')
    const parsed = parseNotesBlock(content)
    expect(parsed.body).toBe('# 标题\n\n正文')
    expect(parsed.notes).toEqual([note])
  })

  it('空便签时不添加块', () => {
    expect(serializeNotesBlock('正文', [])).toBe('正文')
  })
})
