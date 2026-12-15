<script setup lang="ts">
import { computed } from 'vue'
import CodeMirrorEditor from './CodeMirrorEditor.vue'
import type { NoteAnchor, NoteSelection } from '../lib/notes'
import type { Tab } from '../stores/tabs'

const props = defineProps<{
  tab: Tab
  dark?: boolean
  activeNoteId?: string | null
}>()

const emit = defineEmits<{
  (event: 'update:content', value: string): void
  (event: 'save'): void
  (event: 'request-note', selection: NoteSelection, x: number, y: number): void
  (event: 'toggle-note', id: string, anchor: NoteAnchor): void
}>()

const editable = computed(() => !props.tab.readOnly && !props.tab.snapshot)
</script>

<template>
  <section class="code-pane">
    <div class="code-editor" :class="{ 'is-plain-text': tab.kind === 'text' }">
      <CodeMirrorEditor
        :model-value="tab.content"
        :dark="dark"
        :language="tab.language ?? 'text'"
        :read-only="!editable"
        :notes="tab.kind === 'code' ? [] : tab.notes"
        :active-note-id="activeNoteId"
        :allow-notes="tab.kind !== 'code' && editable"
        @update:model-value="(value) => emit('update:content', value)"
        @save="emit('save')"
        @request-note="(selection, x, y) => emit('request-note', selection, x, y)"
        @toggle-note="(id, anchor) => emit('toggle-note', id, anchor)"
      />
    </div>
  </section>
</template>

<style scoped>
.code-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--page-bg);
}

.code-editor {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.code-editor.is-plain-text :deep(.cm-scroller) {
  font-family: var(--md-font-family, 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif);
  font-size: 14.5px;
  line-height: 1.8;
}

.code-editor.is-plain-text :deep(.cm-content) {
  padding: 26px 30px 96px;
}
</style>
