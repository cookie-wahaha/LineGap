import type { DocumentNote } from '@shared/document'

export interface NoteRange {
  note: DocumentNote
  start: number
  end: number
}

export interface NoteSelection {
  quote: string
  prefix: string
  suffix: string
}

export interface NoteAnchor {
  left: number
  top: number
  right: number
  bottom: number
}

export function anchorFromElement(element: Element): NoteAnchor {
  const rects = element.getClientRects()
  const rect = rects.length > 0 ? rects[rects.length - 1] : element.getBoundingClientRect()
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
}

const CONTEXT_LENGTH = 48

export function selectionFromContent(
  content: string,
  quote: string,
  startIndex?: number
): NoteSelection | null {
  const needle = quote.trim()
  if (!needle) return null

  let start = typeof startIndex === 'number' ? content.indexOf(needle, startIndex) : -1
  if (start < 0) start = content.indexOf(needle)
  if (start < 0) {
    const collapsed = needle.replace(/\s+/g, ' ')
    if (collapsed !== needle) {
      const normalizedContent = content.replace(/\s+/g, ' ')
      const normalizedStart = normalizedContent.indexOf(collapsed)
      if (normalizedStart < 0) return null
      // 归一化后只能给出大致上下文，引用本身仍按原文保存
      return {
        quote: needle,
        prefix: normalizedContent.slice(Math.max(0, normalizedStart - CONTEXT_LENGTH), normalizedStart),
        suffix: normalizedContent.slice(
          normalizedStart + collapsed.length,
          normalizedStart + collapsed.length + CONTEXT_LENGTH
        )
      }
    }
    return null
  }

  return {
    quote: needle,
    prefix: content.slice(Math.max(0, start - CONTEXT_LENGTH), start),
    suffix: content.slice(start + needle.length, start + needle.length + CONTEXT_LENGTH)
  }
}

export function createNote(selection: NoteSelection, text: string): DocumentNote {
  const now = new Date().toISOString()
  return {
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    quote: selection.quote,
    prefix: selection.prefix,
    suffix: selection.suffix,
    note: text.trim(),
    createdAt: now,
    updatedAt: now
  }
}

interface Candidate {
  start: number
  score: number
}

function candidatesFor(content: string, note: DocumentNote): Candidate[] {
  const quote = note.quote
  if (!quote) return []

  const result: Candidate[] = []
  let index = content.indexOf(quote)

  while (index >= 0) {
    let score = 0
    if (note.prefix) {
      const before = content.slice(Math.max(0, index - note.prefix.length), index)
      if (before === note.prefix) score += 3
      else if (note.prefix && before.endsWith(note.prefix.slice(-12))) score += 1
    }
    if (note.suffix) {
      const after = content.slice(index + quote.length, index + quote.length + note.suffix.length)
      if (after === note.suffix) score += 3
      else if (note.suffix && after.startsWith(note.suffix.slice(0, 12))) score += 1
    }
    result.push({ start: index, score })
    index = content.indexOf(quote, index + Math.max(1, quote.length))
  }

  return result
}

function findNormalizedRange(content: string, quote: string): { start: number; end: number } | null {
  const collapsed = quote.replace(/\s+/g, ' ')
  if (collapsed === quote) return null

  let text = ''
  const map: number[] = []
  let inWhitespace = false

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]
    if (/\s/.test(char)) {
      if (!inWhitespace) {
        text += ' '
        map.push(index)
        inWhitespace = true
      }
    } else {
      text += char
      map.push(index)
      inWhitespace = false
    }
  }

  const found = text.indexOf(collapsed)
  if (found < 0) return null

  const start = map[found]
  const last = map[found + collapsed.length - 1]
  return { start, end: last + 1 }
}

export function locateNote(content: string, note: DocumentNote): { start: number; end: number } | null {
  const candidates = candidatesFor(content, note)
  if (candidates.length === 0) {
    return findNormalizedRange(content, note.quote)
  }

  const best = candidates.reduce((winner, item) => (item.score > winner.score ? item : winner))
  return { start: best.start, end: best.start + note.quote.length }
}

export function locateNotes(content: string, notes: DocumentNote[]): NoteRange[] {
  const ranges: NoteRange[] = []

  for (const note of notes) {
    const found = locateNote(content, note)
    if (!found) continue
    const overlaps = ranges.some(
      (range) => found.start < range.end && found.end > range.start
    )
    if (!overlaps) {
      ranges.push({ note, start: found.start, end: found.end })
    }
  }

  return ranges.sort((a, b) => a.start - b.start)
}

function quoteBlock(quote: string): string {
  return quote
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n')
}

export function buildNotesSummary(fileName: string, notes: DocumentNote[]): string {
  const lines: string[] = [`# 笔记归档 · ${fileName}`, '', `共 ${notes.length} 条笔记。`, '']

  notes.forEach((note, index) => {
    lines.push(`## ${index + 1}. 原文摘录`, '')
    lines.push(quoteBlock(note.quote), '')
    lines.push('**笔记**', '')
    lines.push(note.note, '')
    lines.push(
      `*创建于 ${new Date(note.createdAt).toLocaleString('zh-CN')} · 更新于 ${new Date(
        note.updatedAt
      ).toLocaleString('zh-CN')}*`,
      ''
    )
  })

  return lines.join('\n').trimEnd() + '\n'
}

export function buildNotesCopyText(notes: DocumentNote[]): string {
  return notes
    .map((note) => `${note.quote.trim()}\n\n${note.note.trim()}`)
    .join('\n\n---\n\n')
}

export function paragraphOfBlock(element: Element | null): HTMLElement | null {
  if (!element) return null
  const block = element.closest(
    'p, li, blockquote, td, th, h1, h2, h3, h4, h5, h6, dd, dt, figcaption'
  )
  return block instanceof HTMLElement ? block : element instanceof HTMLElement ? element : null
}
