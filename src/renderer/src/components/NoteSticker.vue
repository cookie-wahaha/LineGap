<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DocumentNote } from '@shared/document'
import type { NoteAnchor } from '../lib/notes'

const props = defineProps<{
  note: DocumentNote
  anchor: NoteAnchor
  canEdit: boolean
}>()

defineEmits<{
  (event: 'edit'): void
  (event: 'delete'): void
}>()

const sticker = ref<HTMLElement | null>(null)
const position = ref({ x: props.anchor.left, y: props.anchor.bottom + 6 })

const timeLabel = computed(() => {
  const date = new Date(props.note.updatedAt)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
})

async function clampPosition(): Promise<void> {
  await nextTick()
  const element = sticker.value
  if (!element) return

  const gap = 6
  const rect = element.getBoundingClientRect()
  let x = props.anchor.left
  let y = props.anchor.bottom + gap
  if (y + rect.height > window.innerHeight - 10) {
    y = props.anchor.top - rect.height - gap
  }

  position.value = {
    x: Math.max(10, Math.min(x, Math.max(10, window.innerWidth - rect.width - 10))),
    y: Math.max(10, Math.min(y, Math.max(10, window.innerHeight - rect.height - 10)))
  }
}

onMounted(clampPosition)

watch(
  () => [props.anchor.left, props.anchor.top, props.anchor.bottom] as const,
  () => {
    position.value = { x: props.anchor.left, y: props.anchor.bottom + 6 }
    void clampPosition()
  }
)
</script>

<template>
  <aside
    ref="sticker"
    class="note-sticker"
    role="dialog"
    aria-label="笔记"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    @mousedown.stop
    @click.stop
  >
    <span class="note-sticker-tape" aria-hidden="true"></span>
    <time class="note-sticker-time">{{ timeLabel }}</time>
    <p class="note-sticker-text">{{ note.note }}</p>
    <footer v-if="canEdit" class="note-sticker-actions">
      <button type="button" @click="$emit('edit')">编辑</button>
      <button class="danger" type="button" @click="$emit('delete')">删除</button>
    </footer>
  </aside>
</template>

<style scoped>
.note-sticker {
  position: fixed;
  z-index: 95;
  display: flex;
  flex-direction: column;
  width: 258px;
  max-height: min(320px, 60vh);
  padding: 24px 18px 12px;
  border: 1px solid #e7ce86;
  border-radius: 2px;
  background: linear-gradient(160deg, #fff8cf 0%, #fdf1b6 100%);
  box-shadow:
    0 14px 34px rgba(71, 52, 12, 0.2),
    0 2px 5px rgba(71, 52, 12, 0.12);
  color: #4a3813;
  transform: rotate(-0.5deg);
  animation: note-sticker-in 130ms ease-out;
}

.note-sticker::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  background: linear-gradient(135deg, rgba(240, 219, 152, 0) 50%, #efd98f 51%);
  border-bottom-right-radius: 2px;
  box-shadow: -2px -2px 3px rgba(120, 94, 28, 0.12);
}

.note-sticker-tape {
  position: absolute;
  top: -9px;
  left: 50%;
  width: 66px;
  height: 19px;
  background: rgba(255, 255, 255, 0.55);
  box-shadow: 0 1px 3px rgba(80, 62, 20, 0.12);
  transform: translateX(-50%) rotate(1.2deg);
  backdrop-filter: blur(1px);
}

.note-sticker-time {
  color: #9a7936;
  font-size: 10.5px;
  letter-spacing: 0.02em;
}

.note-sticker-text {
  flex: 1;
  margin: 8px 0 12px;
  min-height: 38px;
  color: #3d2e0f;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

.note-sticker-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}

.note-sticker-actions button {
  padding: 2px 7px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #8a651f;
  font-size: 11px;
  cursor: pointer;
}

.note-sticker-actions button:hover {
  background: rgba(138, 101, 31, 0.12);
}

.note-sticker-actions button.danger {
  color: #a33a2b;
}

.note-sticker-actions button.danger:hover {
  background: rgba(163, 58, 43, 0.1);
}

:global(.is-dark) .note-sticker {
  border-color: #7d6a32;
  background: linear-gradient(160deg, #3b351c 0%, #302b17 100%);
  box-shadow:
    0 16px 38px rgba(0, 0, 0, 0.42),
    0 2px 5px rgba(0, 0, 0, 0.3);
  color: #f1e6bf;
}

:global(.is-dark) .note-sticker-time {
  color: #b9a267;
}

:global(.is-dark) .note-sticker-text {
  color: #f5eccd;
}

:global(.is-dark) .note-sticker-actions button {
  color: #d9c07a;
}

:global(.is-dark) .note-sticker-actions button.danger {
  color: #f2a093;
}

@keyframes note-sticker-in {
  from {
    opacity: 0;
    transform: translateY(4px) rotate(-0.5deg) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) rotate(-0.5deg) scale(1);
  }
}
</style>
