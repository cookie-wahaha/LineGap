<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { basicSetup, EditorView } from 'codemirror'
import { Compartment, EditorState, RangeSetBuilder } from '@codemirror/state'
import {
  Decoration,
  keymap,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import type { DocumentNote } from '@shared/document'
import { anchorFromElement, locateNotes, type NoteAnchor, type NoteSelection } from '../lib/notes'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { json } from '@codemirror/lang-json'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { xml } from '@codemirror/lang-xml'
import { yaml } from '@codemirror/lang-yaml'
import { javascript } from '@codemirror/lang-javascript'
import { cpp } from '@codemirror/lang-cpp'
import { oneDark } from '@codemirror/theme-one-dark'

const props = withDefaults(
  defineProps<{
    modelValue: string
    dark?: boolean
    language?: string
    readOnly?: boolean
    notes?: DocumentNote[]
    allowNotes?: boolean
    activeNoteId?: string | null
  }>(),
  {
    dark: false,
    language: 'markdown',
    readOnly: false,
    notes: () => [],
    allowNotes: false,
    activeNoteId: null
  }
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'save'): void
  (event: 'scroll', ratio: number): void
  (event: 'request-note', selection: NoteSelection, x: number, y: number): void
  (event: 'toggle-note', id: string, anchor: NoteAnchor): void
}>()

const root = ref<HTMLDivElement | null>(null)
const darkCompartment = new Compartment()
const languageCompartment = new Compartment()
const readOnlyCompartment = new Compartment()
const notesCompartment = new Compartment()
let view: EditorView | null = null
let applyingExternal = false

function buildNoteDecorations(text: string, notes: DocumentNote[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()

  for (const range of locateNotes(text, notes)) {
    builder.add(
      range.start,
      range.end,
      Decoration.mark({
        class:
          range.note.id === props.activeNoteId
            ? 'cm-linegap-note cm-linegap-note-active'
            : 'cm-linegap-note',
        attributes: { 'data-note-id': range.note.id }
      })
    )
  }

  return builder.finish()
}

function noteHighlightExtension(notes: DocumentNote[]) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(editorView: EditorView) {
        this.decorations = buildNoteDecorations(editorView.state.doc.toString(), notes)
      }

      update(update: ViewUpdate) {
        if (update.docChanged) {
          this.decorations = buildNoteDecorations(update.state.doc.toString(), notes)
        }
      }
    },
    {
      decorations: (plugin) => plugin.decorations
    }
  )
}

function handleContextMenu(event: MouseEvent): void {
  if (!view || !props.allowNotes) return

  const selection = view.state.selection.main
  if (selection.empty) return

  event.preventDefault()
  event.stopPropagation()
  emit(
    'request-note',
    {
      quote: view.state.sliceDoc(selection.from, selection.to),
      prefix: view.state.sliceDoc(Math.max(0, selection.from - 48), selection.from),
      suffix: view.state.sliceDoc(
        selection.to,
        Math.min(view.state.doc.length, selection.to + 48)
      )
    },
    event.clientX,
    event.clientY
  )
}

function handleNoteClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('.cm-linegap-note')
  if (!target) return

  const id = target.dataset.noteId
  if (!id) return

  event.stopPropagation()
  emit('toggle-note', id, anchorFromElement(target))
}

function languageExtension(language?: string) {
  switch (language) {
    case 'markdown':
      return [markdown({ base: markdownLanguage })]
    case 'java':
      return [java()]
    case 'python':
      return [python()]
    case 'sql':
      return [sql()]
    case 'json':
      return [json()]
    case 'html':
      return [html()]
    case 'css':
    case 'scss':
    case 'less':
      return [css()]
    case 'xml':
      return [xml()]
    case 'yaml':
      return [yaml()]
    case 'javascript':
    case 'typescript':
      return [javascript({ typescript: language === 'typescript', jsx: true })]
    case 'c':
    case 'cpp':
      return [cpp()]
    default:
      return []
  }
}

const baseTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--page-bg)'
  },
  '.cm-scroller': {
    fontFamily:
      "'Cascadia Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
    lineHeight: '1.7'
  },
  '.cm-content': {
    padding: '22px 0 88px',
    caretColor: 'var(--chrome-fg)'
  },
  '.cm-gutters': {
    border: 'none',
    backgroundColor: 'var(--page-bg)',
    color: 'var(--chrome-muted)'
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(127, 137, 151, 0.08)'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent'
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 14px 0 18px'
  },
  '.cm-linegap-note': {
    backgroundColor: 'color-mix(in srgb, var(--note-mark-color, #facc15) 38%, transparent)',
    boxShadow: 'inset 0 -2px 0 var(--note-mark-color, #facc15)',
    borderRadius: '2px',
    cursor: 'pointer'
  },
  '.cm-linegap-note-active': {
    backgroundColor: 'color-mix(in srgb, var(--note-mark-color, #facc15) 68%, transparent)',
    boxShadow: 'inset 0 -2px 0 var(--note-mark-color, #facc15)'
  }
})

const updateListener = EditorView.updateListener.of((update) => {
  if (update.docChanged && !applyingExternal) {
    emit('update:modelValue', update.state.doc.toString())
  }
})

function handleScroll(): void {
  if (!view) return
  const scroller = view.scrollDOM
  const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  emit('scroll', max > 0 ? scroller.scrollTop / max : 0)
}

onMounted(() => {
  if (!root.value) return

  const state = EditorState.create({
    doc: props.modelValue,
    extensions: [
      basicSetup,
      languageCompartment.of(languageExtension(props.language)),
      EditorView.lineWrapping,
      EditorState.tabSize.of(2),
      EditorView.contentAttributes.of({ spellcheck: 'false' }),
      readOnlyCompartment.of([
        EditorState.readOnly.of(props.readOnly),
        EditorView.editable.of(!props.readOnly)
      ]),
      notesCompartment.of(noteHighlightExtension(props.notes)),
      keymap.of([
        {
          key: 'Mod-s',
          preventDefault: true,
          run: () => {
            emit('save')
            return true
          }
        },
        indentWithTab
      ]),
      updateListener,
      darkCompartment.of(props.dark ? oneDark : []),
      baseTheme
    ]
  })

  view = new EditorView({ state, parent: root.value })
  view.scrollDOM.addEventListener('scroll', handleScroll, { passive: true })
  view.contentDOM.addEventListener('contextmenu', handleContextMenu)
  view.contentDOM.addEventListener('click', handleNoteClick)
  if (!props.readOnly) view.focus()
})

onBeforeUnmount(() => {
  view?.scrollDOM.removeEventListener('scroll', handleScroll)
  view?.contentDOM.removeEventListener('contextmenu', handleContextMenu)
  view?.contentDOM.removeEventListener('click', handleNoteClick)
  view?.destroy()
  view = null
})

watch(
  () => props.dark,
  (dark) => {
    view?.dispatch({
      effects: darkCompartment.reconfigure(dark ? oneDark : [])
    })
  }
)

watch(
  () => props.language,
  (language) => {
    view?.dispatch({
      effects: languageCompartment.reconfigure(languageExtension(language))
    })
  }
)

watch(
  () => [props.notes, props.activeNoteId] as const,
  ([notes]) => {
    view?.dispatch({
      effects: notesCompartment.reconfigure(noteHighlightExtension(notes))
    })
  },
  { deep: true }
)

watch(
  () => props.readOnly,
  (readOnly) => {
    view?.dispatch({
      effects: readOnlyCompartment.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly)
      ])
    })
    if (!readOnly) view?.focus()
  }
)

watch(
  () => props.modelValue,
  (value) => {
    if (!view) return
    if (value === view.state.doc.toString()) return

    const anchor = Math.min(view.state.selection.main.anchor, value.length)
    const head = Math.min(view.state.selection.main.head, value.length)
    applyingExternal = true
    try {
      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: value
        },
        selection: { anchor, head }
      })
    } finally {
      applyingExternal = false
    }
  }
)

defineExpose({
  focus: () => view?.focus()
})
</script>

<template>
  <div ref="root" class="editor-root"></div>
</template>

<style scoped>
.editor-root {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--page-bg);
}

.editor-root :deep(.cm-editor) {
  height: 100%;
  font-size: 13.5px;
}

.editor-root :deep(.cm-focused) {
  outline: none;
}
</style>
