<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NotebookPen, Trash2, X } from '@lucide/vue'

const props = defineProps<{
  mode: 'create' | 'edit'
  note: string
}>()

const emit = defineEmits<{
  (event: 'save', text: string): void
  (event: 'delete'): void
  (event: 'close'): void
}>()

const text = ref(props.note)
const textarea = ref<HTMLTextAreaElement | null>(null)

function submit(): void {
  const value = text.value.trim()
  if (!value) return
  emit('save', value)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    submit()
  }
}

watch(
  () => props.note,
  (value) => {
    text.value = value
  }
)

onMounted(async () => {
  await nextTick()
  textarea.value?.focus()
  textarea.value?.setSelectionRange(text.value.length, text.value.length)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="note-overlay" @mousedown.self="emit('close')">
    <div class="note-dialog" role="dialog" aria-modal="true" aria-label="笔记">
      <header class="note-dialog-head">
        <span class="note-dialog-title">
          <NotebookPen :size="15" />
          {{ mode === 'create' ? '增加笔记' : '编辑笔记' }}
        </span>
        <button class="note-close" type="button" title="关闭" @click="emit('close')">
          <X :size="15" />
        </button>
      </header>

      <textarea ref="textarea" v-model="text" class="note-input" rows="5"></textarea>

      <footer class="note-actions">
        <button
          v-if="mode === 'edit'"
          class="note-button danger"
          type="button"
          @click="emit('delete')"
        >
          <Trash2 :size="13" />
          <span>删除</span>
        </button>
        <span class="note-spacer"></span>
        <button class="note-button" type="button" @click="emit('close')">取消</button>
        <button class="note-button primary" type="button" :disabled="!text.trim()" @click="submit">
          {{ mode === 'create' ? '添加' : '保存' }}
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.note-overlay {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 20, 30, 0.3);
  backdrop-filter: blur(2px);
}

.note-dialog {
  display: flex;
  flex-direction: column;
  width: min(470px, 100%);
  padding: 18px 20px 14px;
  border: 1px solid var(--chrome-border);
  border-radius: 13px;
  background: #ffffff;
  box-shadow: 0 24px 70px rgba(15, 20, 30, 0.26);
}

.note-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.note-dialog-title {
  display: flex;
  align-items: center;
  gap: 7px;
  color: #b45309;
  font-size: 14px;
  font-weight: 650;
}

.note-close {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--chrome-muted);
  cursor: pointer;
}

.note-close:hover {
  background: rgba(20, 24, 31, 0.06);
}

.note-input {
  margin-top: 14px;
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid var(--chrome-border);
  border-radius: 8px;
  background: #fbfbfa;
  color: var(--chrome-fg);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  resize: vertical;
}

.note-input:focus {
  outline: 2px solid rgba(245, 158, 11, 0.35);
  border-color: #f59e0b;
}

.note-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.note-spacer {
  flex: 1;
}

.note-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 13px;
  border: 1px solid var(--chrome-border);
  border-radius: 6px;
  background: transparent;
  color: var(--chrome-fg);
  font-size: 12px;
  cursor: pointer;
}

.note-button:hover:not(:disabled) {
  background: rgba(20, 24, 31, 0.05);
}

.note-button.primary {
  border-color: #d97706;
  background: #f59e0b;
  color: #ffffff;
}

.note-button.primary:hover:not(:disabled) {
  background: #d97706;
}

.note-button.primary:disabled {
  opacity: 0.45;
  cursor: default;
}

.note-button.danger {
  border-color: rgba(185, 28, 28, 0.3);
  color: #b91c1c;
}

.note-hint {
  margin: 9px 0 0;
  color: var(--chrome-muted);
  font-size: 10.5px;
  text-align: right;
}

:global(.is-dark) .note-dialog {
  background: #23262c;
}

:global(.is-dark) .note-input {
  background: #1b1d21;
}
</style>
