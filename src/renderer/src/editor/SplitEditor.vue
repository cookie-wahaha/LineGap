<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, Save } from '@lucide/vue'
import MarkdownPreview from '../preview/MarkdownPreview.vue'
import CodeMirrorEditor from './CodeMirrorEditor.vue'
import type { NoteAnchor, NoteSelection } from '../lib/notes'
import type { Tab } from '../stores/tabs'

const props = withDefaults(
  defineProps<{
    tab: Tab
    themeCss?: string
    dark?: boolean
    fontSize?: number
    contentWidth?: number
    fontFamily?: string
    splitRatio?: number
    activeNoteId?: string | null
  }>(),
  {
    themeCss: '',
    dark: false,
    fontSize: 15,
    contentWidth: 900,
    fontFamily: '',
    splitRatio: 0.5,
    activeNoteId: null
  }
)

const emit = defineEmits<{
  (event: 'update:content', value: string): void
  (event: 'save'): void
  (event: 'exit'): void
  (event: 'update:splitRatio', value: number): void
  (event: 'open-link', href: string): void
  (event: 'open-image', src: string): void
  (event: 'notify', message: string, type?: 'info' | 'error'): void
  (event: 'request-note', selection: NoteSelection, x: number, y: number): void
  (event: 'toggle-note', id: string, anchor: NoteAnchor): void
}>()

const bodyEl = ref<HTMLDivElement | null>(null)
const previewRef = ref<{ scrollToRatio(ratio: number): void } | null>(null)
const localRatio = ref(props.splitRatio)
const lastEditorRatio = ref(0)

const dirty = computed(
  () =>
    props.tab.content !== props.tab.savedContent ||
    JSON.stringify(props.tab.notes) !== JSON.stringify(props.tab.savedNotes)
)
const columns = computed(
  () => `${Math.round(localRatio.value * 1000) / 10}% 6px minmax(0, 1fr)`
)

watch(
  () => props.splitRatio,
  (value) => {
    localRatio.value = value
  }
)

function applyRatio(clientX: number): void {
  const rect = bodyEl.value?.getBoundingClientRect()
  if (!rect || rect.width === 0) return
  const next = Math.max(0.25, Math.min(0.75, (clientX - rect.left) / rect.width))
  localRatio.value = next
  emit('update:splitRatio', next)
}

function stopDragging(): void {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', stopDragging)
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
}

function onPointerMove(event: PointerEvent): void {
  applyRatio(event.clientX)
}

function startDragging(event: PointerEvent): void {
  event.preventDefault()
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  applyRatio(event.clientX)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', stopDragging)
}

function resetRatio(): void {
  localRatio.value = 0.5
  emit('update:splitRatio', 0.5)
}

function onEditorScroll(ratio: number): void {
  lastEditorRatio.value = ratio
  previewRef.value?.scrollToRatio(ratio)
}

function onPreviewRendered(): void {
  requestAnimationFrame(() => {
    previewRef.value?.scrollToRatio(lastEditorRatio.value)
  })
}
</script>

<template>
  <section class="split-editor">
    <div class="edit-bar">
      <div class="edit-status" :title="tab.path ?? tab.name">
        <span class="edit-dot" :class="{ dirty }"></span>
        <span class="edit-state">{{ dirty ? '已修改' : '已保存' }}</span>
        <span class="edit-path">{{ tab.name }}</span>
      </div>
      <div class="edit-actions">
        <button class="edit-action" type="button" title="保存 (Ctrl+S)" @click="emit('save')">
          <Save :size="14" />
          <span>保存</span>
        </button>
        <button class="edit-action primary" type="button" title="完成 (Ctrl+E)" @click="emit('exit')">
          <Check :size="14" />
          <span>完成</span>
        </button>
      </div>
    </div>

    <div ref="bodyEl" class="split-body" :style="{ gridTemplateColumns: columns }">
      <div class="editor-pane">
        <CodeMirrorEditor
          :model-value="tab.content"
          :dark="dark"
          :notes="tab.notes"
          :active-note-id="activeNoteId"
          allow-notes
          @update:model-value="(value) => emit('update:content', value)"
          @save="emit('save')"
          @scroll="onEditorScroll"
          @request-note="(selection, x, y) => emit('request-note', selection, x, y)"
          @toggle-note="(id, anchor) => emit('toggle-note', id, anchor)"
        />
      </div>

      <div
        class="split-handle"
        role="separator"
        aria-orientation="vertical"
        title="拖动调整分屏比例，双击复位"
        @pointerdown="startDragging"
        @dblclick="resetRatio"
      ></div>

      <div class="preview-pane">
        <MarkdownPreview
          ref="previewRef"
          :content="tab.content"
          :doc-path="tab.path ?? ''"
          :theme-css="themeCss"
          :dark="dark"
          :font-size="fontSize"
          :content-width="contentWidth"
          :font-family="fontFamily"
          :notes="tab.notes"
          :active-note-id="activeNoteId"
          @open-link="(href) => emit('open-link', href)"
          @open-image="(src) => emit('open-image', src)"
          @notify="(message, type) => emit('notify', message, type)"
          @rendered="onPreviewRendered"
          @request-note="(selection, x, y) => emit('request-note', selection, x, y)"
          @toggle-note="(id, anchor) => emit('toggle-note', id, anchor)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.split-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--page-bg);
}

.edit-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: 0 0 38px;
  height: 38px;
  padding: 0 12px 0 18px;
  border-bottom: 1px solid var(--chrome-border);
  background: var(--chrome-bg);
}

.edit-status {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--chrome-muted);
  font-size: 11.5px;
}

.edit-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: #2da44e;
}

.edit-dot.dirty {
  background: #d97706;
}

.edit-state {
  flex: 0 0 auto;
  color: var(--chrome-fg);
}

.edit-path {
  overflow: hidden;
  max-width: min(46vw, 520px);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.edit-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.edit-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--chrome-fg);
  font-size: 11.5px;
  cursor: pointer;
}

.edit-action:hover {
  background: rgba(20, 24, 31, 0.06);
}

.edit-action.primary {
  border-color: var(--chrome-border);
  background: var(--page-bg);
}

.edit-action.primary:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.is-dark .edit-action:hover {
  background: rgba(255, 255, 255, 0.07);
}

.is-dark .edit-action.primary {
  background: transparent;
}

.split-body {
  display: grid;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.editor-pane,
.preview-pane {
  min-width: 0;
  height: 100%;
  overflow: hidden;
}

.split-handle {
  position: relative;
  z-index: 2;
  background: var(--chrome-border);
  cursor: col-resize;
  transition: background 0.12s ease;
}

.split-handle:hover {
  background: var(--accent);
}

.split-handle::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2px;
  height: 28px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.55);
  opacity: 0;
  transform: translate(-50%, -50%);
  transition: opacity 0.12s ease;
}

.split-handle:hover::after {
  opacity: 1;
}
</style>
