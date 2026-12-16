<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import katexCss from 'katex/dist/katex.min.css?inline'
import baseCss from './base.css?inline'
import { classifyHref } from '@shared/paths'
import type { DocumentNote } from '@shared/document'
import {
  anchorFromElement,
  locateNotes,
  paragraphOfBlock,
  type NoteAnchor,
  type NoteSelection,
  type NoteRange
} from '@renderer/lib/notes'
import { renderMarkdown } from './markdown'
import { rewritePreviewAssets } from './assets'
import { buildUserSettingsCss } from './theme'

const props = withDefaults(
  defineProps<{
    content: string
    docPath: string
    themeCss?: string
    dark?: boolean
    fontSize?: number
    contentWidth?: number
    fontFamily?: string
    notes?: DocumentNote[]
    activeNoteId?: string | null
  }>(),
  {
    themeCss: '',
    dark: false,
    fontSize: 15,
    contentWidth: 900,
    fontFamily: '',
    notes: () => [],
    activeNoteId: null
  }
)

const emit = defineEmits<{
  (event: 'open-link', href: string): void
  (event: 'open-image', src: string): void
  (event: 'notify', message: string, type?: 'info' | 'error'): void
  (event: 'rendered'): void
  (event: 'request-note', selection: NoteSelection, x: number, y: number): void
  (event: 'toggle-note', id: string, anchor: NoteAnchor): void
}>()

const scrollEl = ref<HTMLDivElement | null>(null)
const hostEl = ref<HTMLDivElement | null>(null)

let shadow: ShadowRoot | null = null
let contentEl: HTMLDivElement | null = null
let themeStyle: HTMLStyleElement | null = null
let noteStyle: HTMLStyleElement | null = null
let renderTimer: number | undefined
let renderToken = 0
let mermaidModule: typeof import('mermaid').default | null = null
let mermaidSequence = 0

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function updateHostVariables(): void {
  const host = hostEl.value
  if (!host) return

  host.style.setProperty('--md-font-size', `${props.fontSize}px`)
  host.style.setProperty('--md-content-width', `${props.contentWidth}px`)

  if (props.fontFamily) {
    host.style.setProperty('--md-font-family', props.fontFamily)
  } else {
    host.style.removeProperty('--md-font-family')
  }
}

function updateTheme(): void {
  if (themeStyle) themeStyle.textContent = props.themeCss
  contentEl?.classList.toggle('linegap-dark', props.dark)
  updateHostVariables()
}

function clearNoteDecorations(): void {
  if (!contentEl) return

  for (const mark of Array.from(
    contentEl.querySelectorAll<HTMLElement>('mark.linegap-note-mark')
  )) {
    const parent = mark.parentNode
    if (parent) {
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
      mark.remove()
    }
  }

  for (const element of Array.from(
    contentEl.querySelectorAll('.linegap-note-marker')
  )) {
    element.remove()
  }
}

interface TextEntry {
  node: Text
  start: number
  end: number
}

function collectTextEntries(): { entries: TextEntry[]; text: string } {
  const entries: TextEntry[] = []
  if (!contentEl) return { entries, text: '' }

  const walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT)
  let offset = 0

  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const parent = node.parentElement
    if (
      !parent ||
      parent.closest('pre, script, style, button, .mermaid-block, .linegap-note-marker')
    ) {
      continue
    }
    if (!node.length) continue
    entries.push({ node, start: offset, end: offset + node.length })
    offset += node.length
  }

  return { entries, text: entries.map((entry) => entry.node.data).join('') }
}

function offsetInEntries(
  entries: TextEntry[],
  container: Node,
  offset: number
): number | null {
  if (container.nodeType === Node.TEXT_NODE) {
    const entry = entries.find((item) => item.node === container)
    if (!entry) return null
    return entry.start + Math.min(offset, entry.node.length)
  }

  const element = container as Element
  const child = element.childNodes[offset] ?? null
  if (!child) {
    const entry = entries.find((item) => item.node === element.lastChild)
    return entry ? entry.end : null
  }

  for (const entry of entries) {
    if (child === entry.node || child.contains(entry.node)) return entry.start
  }
  return null
}

function appendNoteMarker(block: HTMLElement, note: DocumentNote): void {
  const marker = document.createElement('button')
  marker.type = 'button'
  marker.className = 'linegap-note-marker'
  if (props.activeNoteId === note.id) marker.classList.add('is-expanded')
  marker.dataset.noteToggle = note.id
  marker.dataset.noteId = note.id
  marker.title = '查看笔记'
  block.appendChild(marker)
}

function wrapRange(
  entry: TextEntry,
  range: NoteRange,
  localStart: number,
  localEnd: number
): void {
  const target = entry.node
  let middle: Text = target

  if (localStart > 0) middle = target.splitText(localStart)
  const length = localEnd - localStart
  if (length < middle.length) middle.splitText(length)
  if (!middle.parentNode) return

  const mark = document.createElement('mark')
  mark.className = 'linegap-note-mark'
  mark.dataset.noteId = range.note.id
  if (props.activeNoteId === range.note.id) mark.classList.add('is-active')
  middle.parentNode.insertBefore(mark, middle)
  mark.appendChild(middle)
}

function applyNoteDecorations(): void {
  if (!contentEl) return

  clearNoteDecorations()

  const { entries, text } = collectTextEntries()
  if (entries.length === 0 || !text) return

  const ranges = locateNotes(text, props.notes)
  const markerBlocks = new Map<string, { block: HTMLElement; note: DocumentNote }>()

  for (const range of ranges) {
    const endEntry = entries.find((entry) => range.end > entry.start && range.end <= entry.end)
    if (!endEntry) continue

    const block = paragraphOfBlock(endEntry.node.parentElement)
    if (block) {
      markerBlocks.set(range.note.id, { block, note: range.note })
    }
  }

  for (const range of [...ranges].sort((a, b) => b.start - a.start)) {
    const intersecting = entries.filter(
      (entry) => range.start < entry.end && range.end > entry.start
    )

    for (const entry of intersecting) {
      const localStart = Math.max(range.start, entry.start) - entry.start
      const localEnd = Math.min(range.end, entry.end) - entry.start
      if (localEnd > localStart) {
        wrapRange(entry, range, localStart, localEnd)
      }
    }
  }

  for (const item of markerBlocks.values()) {
    appendNoteMarker(item.block, item.note)
  }
}

const NOTE_STYLE = `
.linegap-note-mark {
  padding: 1px 0;
  border-radius: 2px;
  background: color-mix(in srgb, var(--note-mark-color, #facc15) 42%, transparent);
  color: inherit;
  box-shadow: inset 0 -2px 0 var(--note-mark-color, #facc15);
  cursor: pointer;
}
.linegap-dark .linegap-note-mark {
  background: color-mix(in srgb, var(--note-mark-color, #facc15) 36%, transparent);
  box-shadow: inset 0 -2px 0 var(--note-mark-color, #facc15);
}
.linegap-note-marker {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  margin: 0 2px 0 4px;
  padding: 0;
  border: 0;
  border-radius: 4px 4px 4px 1px;
  background: var(--note-mark-color, #facc15);
  vertical-align: super;
  cursor: pointer;
  transition: transform 0.12s ease, background 0.12s ease;
}
.linegap-note-marker::before {
  content: "";
  width: 7px;
  height: 1.5px;
  border-radius: 1px;
  background: var(--note-mark-contrast, #fff);
  box-shadow: 0 -3px 0 var(--note-mark-contrast, #fff), 0 3px 0 var(--note-mark-contrast, #fff);
}
.linegap-note-marker:hover,
.linegap-note-marker.is-expanded {
  background: color-mix(in srgb, var(--note-mark-color, #facc15) 78%, black);
  transform: translateY(-1px);
}
.linegap-note-mark.is-active {
  background: color-mix(in srgb, var(--note-mark-color, #facc15) 68%, transparent);
  box-shadow: inset 0 -2px 0 var(--note-mark-color, #facc15);
}
.linegap-dark .linegap-note-mark.is-active {
  background: color-mix(in srgb, var(--note-mark-color, #facc15) 56%, transparent);
}
`

function setupShadow(): void {
  const host = hostEl.value
  if (!host || shadow) return

  shadow = host.attachShadow({ mode: 'open' })

  const katexStyle = document.createElement('style')
  katexStyle.textContent = katexCss

  const baseStyle = document.createElement('style')
  baseStyle.textContent = baseCss

  themeStyle = document.createElement('style')

  const settingsStyle = document.createElement('style')
  settingsStyle.textContent = buildUserSettingsCss()

  noteStyle = document.createElement('style')
  noteStyle.textContent = NOTE_STYLE

  contentEl = document.createElement('div')
  contentEl.className = 'markdown-body'

  shadow.append(katexStyle, baseStyle, themeStyle, settingsStyle, noteStyle, contentEl)
  updateTheme()

  host.addEventListener('click', handleClick)
  contentEl.addEventListener('contextmenu', handleContextMenu)
  updateHostVariables()
}

function decorateContent(): void {
  if (!contentEl) return

  for (const pre of Array.from(contentEl.querySelectorAll<HTMLPreElement>('pre.code-block'))) {
    if (pre.querySelector('.copy-btn')) continue
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy-btn'
    button.textContent = '复制'
    button.setAttribute('aria-label', '复制代码')
    pre.appendChild(button)
  }

  for (const image of Array.from(contentEl.querySelectorAll('img'))) {
    image.setAttribute('data-zoomable', 'true')
  }

  applyNoteDecorations()
}

function shadowSelection(): Selection | null {
  const root = shadow as (ShadowRoot & { getSelection?: () => Selection | null }) | null
  if (root?.getSelection) return root.getSelection()
  return window.getSelection()
}

function handleContextMenu(event: MouseEvent): void {
  const selection = shadowSelection()
  if (!contentEl || !selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  if (!contentEl.contains(range.commonAncestorContainer)) return

  const selectedText = selection.toString().trim()
  if (!selectedText) return

  const { entries, text } = collectTextEntries()
  const rawStart = offsetInEntries(entries, range.startContainer, range.startOffset)
  const rawEnd = offsetInEntries(entries, range.endContainer, range.endOffset)

  let quote = selectedText
  let start = text.indexOf(selectedText)

  if (rawStart !== null && rawEnd !== null && rawEnd > rawStart) {
    const raw = text.slice(rawStart, rawEnd)
    const leading = raw.length - raw.trimStart().length
    const trailing = raw.length - raw.trimEnd().length
    start = rawStart + leading
    quote = text.slice(start, rawEnd - trailing)
  }

  if (start < 0 || !quote) return

  event.preventDefault()
  event.stopPropagation()
  emit(
    'request-note',
    {
      quote,
      prefix: text.slice(Math.max(0, start - 48), start),
      suffix: text.slice(start + quote.length, start + quote.length + 48)
    },
    event.clientX,
    event.clientY
  )
}

function restoreScroll(scrollTop: number): void {
  requestAnimationFrame(() => {
    const scroller = scrollEl.value
    if (!scroller) return
    scroller.scrollTop = Math.min(scrollTop, Math.max(0, scroller.scrollHeight - scroller.clientHeight))
  })
}

function renderNow(): void {
  if (!contentEl) return

  const token = ++renderToken
  const previousScroll = scrollEl.value?.scrollTop ?? 0
  const html = rewritePreviewAssets(renderMarkdown(props.content), props.docPath)

  contentEl.innerHTML = html
  decorateContent()
  restoreScroll(previousScroll)
  emit('rendered')
  void renderMermaid(token)
}

function scheduleRender(delay = 120): void {
  window.clearTimeout(renderTimer)
  renderTimer = window.setTimeout(() => renderNow(), delay)
}

function extractMermaidSource(block: HTMLElement): string {
  return block.querySelector('.mermaid-src')?.textContent ?? ''
}

async function renderMermaid(token: number): Promise<void> {
  const blocks = Array.from(
    contentEl?.querySelectorAll<HTMLElement>('.mermaid-block') ?? []
  )
  if (blocks.length === 0) return

  try {
    if (!mermaidModule) {
      const module = await import('mermaid')
      mermaidModule = module.default
    }

    if (token !== renderToken) return

    mermaidModule.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: props.dark ? 'dark' : 'default',
      fontFamily: props.fontFamily || undefined
    })
  } catch (error) {
    for (const block of blocks) {
      block.innerHTML = `<pre class="mermaid-error">Mermaid 初始化失败\n${escapeHtml(String(error))}</pre>`
    }
    return
  }

  for (const block of blocks) {
    if (token !== renderToken) return

    try {
      const result = await mermaidModule.render(
        `linegap-mermaid-${Date.now()}-${mermaidSequence++}`,
        extractMermaidSource(block)
      )

      if (token !== renderToken) return
      block.innerHTML = result.svg
      result.bindFunctions?.(block)
    } catch (error) {
      if (token !== renderToken) return
      block.innerHTML = `<pre class="mermaid-error">图表渲染失败\n${escapeHtml(
        error instanceof Error ? error.message : String(error)
      )}</pre>`
    }
  }

  emit('rendered')
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = document.execCommand('copy')
      textarea.remove()
      return copied
    } catch {
      return false
    }
  }
}

function scrollToAnchor(hash: string): void {
  if (!shadow) return
  const id = decodeURIComponent(hash.replace(/^#/, ''))
  if (!id) return

  const target = shadow.getElementById(id)
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function handleClick(event: MouseEvent): void {
  const path = event.composedPath()

  const toggle = path.find(
    (item): item is HTMLElement =>
      item instanceof HTMLElement &&
      Boolean(item.dataset.noteToggle || (item.tagName === 'MARK' && item.dataset.noteId))
  )
  if (toggle) {
    event.preventDefault()
    event.stopPropagation()
    const id = toggle.dataset.noteToggle ?? toggle.dataset.noteId
    if (id) {
      const marks = Array.from(
        contentEl?.querySelectorAll<HTMLElement>('mark.linegap-note-mark') ?? []
      )
      const anchorElement = marks.find((mark) => mark.dataset.noteId === id) ?? toggle
      emit('toggle-note', id, anchorFromElement(anchorElement))
    }
    return
  }

  const copyButton = path.find(
    (item): item is HTMLElement =>
      item instanceof HTMLElement && item.classList.contains('copy-btn')
  )
  if (copyButton) {
    event.preventDefault()
    event.stopPropagation()
    const pre = copyButton.closest('pre')
    const code = pre?.querySelector('code')
    if (!code) return

    void copyText(code.textContent ?? '').then((copied) => {
      if (!copied) {
        emit('notify', '复制失败', 'error')
        return
      }
      copyButton.textContent = '已复制'
      copyButton.classList.add('copied')
      window.setTimeout(() => {
        copyButton.textContent = '复制'
        copyButton.classList.remove('copied')
      }, 1200)
    })
    return
  }

  const anchor = path.find((item): item is HTMLAnchorElement => item instanceof HTMLAnchorElement)
  if (anchor) {
    event.preventDefault()
    const href = anchor.getAttribute('href') ?? ''
    const classified = classifyHref(props.docPath, href)

    if (classified.kind === 'anchor') {
      scrollToAnchor(classified.hash ?? '')
      return
    }

    emit('open-link', href)
    return
  }

  const image = path.find((item): item is HTMLImageElement => item instanceof HTMLImageElement)
  if (image?.src) {
    event.preventDefault()
    emit('open-image', image.src)
  }
}

function scrollToRatio(ratio: number): void {
  const scroller = scrollEl.value
  if (!scroller) return
  const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  scroller.scrollTop = Math.max(0, Math.min(1, ratio)) * max
}

onMounted(() => {
  setupShadow()
  renderNow()
})

onBeforeUnmount(() => {
  window.clearTimeout(renderTimer)
  hostEl.value?.removeEventListener('click', handleClick)
  contentEl?.removeEventListener('contextmenu', handleContextMenu)
  shadow = null
  contentEl = null
  themeStyle = null
  noteStyle = null
})

watch(
  () => props.content,
  () => scheduleRender(140)
)

watch(
  () => props.docPath,
  () => renderNow()
)

watch(
  () => [props.themeCss, props.dark] as const,
  () => {
    updateTheme()
    renderNow()
  }
)

watch(
  () => [props.fontSize, props.contentWidth, props.fontFamily] as const,
  () => updateHostVariables()
)

watch(
  () => [props.notes, props.activeNoteId] as const,
  () => {
    if (contentEl) applyNoteDecorations()
  },
  { deep: true }
)

defineExpose({
  scrollToRatio,
  scrollToAnchor
})
</script>

<template>
  <div ref="scrollEl" class="preview-scroll">
    <div ref="hostEl" class="preview-host"></div>
  </div>
</template>

<style scoped>
.preview-scroll {
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
}

.preview-host {
  min-height: 100%;
}
</style>
