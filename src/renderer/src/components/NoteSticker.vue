<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DocumentNote } from '@shared/document'
import type { NoteFastenerStyle } from '@shared/types'
import { contrastColor, isLightColor } from '../lib/colors'
import type { NoteAnchor } from '../lib/notes'

const props = defineProps<{
  note: DocumentNote
  anchor: NoteAnchor
  canEdit: boolean
  paperColor: string
  fastenerColor: string
  fastenerStyle: NoteFastenerStyle
}>()

defineEmits<{
  (event: 'edit'): void
  (event: 'delete'): void
}>()

const sticker = ref<HTMLElement | null>(null)
const anchorCenterX = (props.anchor.left + props.anchor.right) / 2
const position = ref({ x: Math.max(10, anchorCenterX - 129), y: props.anchor.bottom + 6 })
const fastenerLeft = ref(0)
const placement = ref<'below' | 'above'>('below')

const inkColor = computed(() => contrastColor(props.paperColor, '#3d2e0f', '#ffffff'))
const dangerColor = computed(() => (isLightColor(props.paperColor) ? '#a33a2b' : '#fca5a5'))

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

function fastenerWidth(): number {
  if (props.fastenerStyle === 'tape') return 64
  if (props.fastenerStyle === 'pin' || props.fastenerStyle === 'clip') return 28
  return 0
}

async function clampPosition(): Promise<void> {
  await nextTick()
  const element = sticker.value
  if (!element) return

  const gap = 6
  const rect = element.getBoundingClientRect()
  const width = element.offsetWidth || rect.width
  const centerX = (props.anchor.left + props.anchor.right) / 2
  let x = centerX - width / 2
  let y = props.anchor.bottom + gap
  let nextPlacement: 'below' | 'above' = 'below'

  if (y + rect.height > window.innerHeight - 10) {
    y = props.anchor.top - rect.height - gap
    nextPlacement = 'above'
  }

  x = Math.max(10, Math.min(x, Math.max(10, window.innerWidth - width - 10)))
  y = Math.max(10, Math.min(y, Math.max(10, window.innerHeight - rect.height - 10)))
  position.value = { x, y }
  placement.value = nextPlacement

  const fw = fastenerWidth()
  const centerOffset = centerX - x
  fastenerLeft.value = fw
    ? Math.max(0, Math.min(centerOffset - fw / 2, Math.max(0, width - fw)))
    : 0
}

onMounted(clampPosition)

watch(
  () => [
    props.anchor.left,
    props.anchor.top,
    props.anchor.bottom,
    props.fastenerStyle,
    props.paperColor,
    props.fastenerColor
  ],
  () => {
    const centerX = (props.anchor.left + props.anchor.right) / 2
    position.value = { x: Math.max(10, centerX - 129), y: props.anchor.bottom + 6 }
    void clampPosition()
  }
)
</script>

<template>
  <aside
    ref="sticker"
    class="note-sticker"
    :class="[`is-${placement}`, { 'is-above': placement === 'above' }]"
    role="dialog"
    aria-label="笔记"
    :style="{
      left: `${position.x}px`,
      top: `${position.y}px`,
      '--paper-color': paperColor,
      '--fastener-color': fastenerColor,
      '--ink-color': inkColor,
      '--danger-color': dangerColor
    }"
    @mousedown.stop
    @click.stop
  >
    <span
      v-if="fastenerStyle === 'tape'"
      class="note-fastener note-fastener-tape"
      :style="{ left: `${fastenerLeft}px` }"
      aria-hidden="true"
    ></span>
    <svg
      v-else-if="fastenerStyle === 'pin'"
      class="note-fastener note-fastener-pin"
      :style="{ left: `${fastenerLeft}px` }"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle cx="12" cy="6" r="4" fill="currentColor" />
      <path d="M10 9h4l1.6 6h-7.2L10 9Z" fill="currentColor" />
      <path
        d="M12 15v7"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
      />
    </svg>
    <svg
      v-else-if="fastenerStyle === 'clip'"
      class="note-fastener note-fastener-clip"
      :style="{ left: `${fastenerLeft}px` }"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>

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
  --paper-color: #fff6c8;
  --fastener-color: #ffffff;
  --ink-color: #3d2e0f;
  --danger-color: #a33a2b;
  position: fixed;
  z-index: 95;
  display: flex;
  flex-direction: column;
  width: 258px;
  max-height: min(320px, 60vh);
  padding: 24px 18px 12px;
  border: 1px solid color-mix(in srgb, var(--paper-color) 55%, #7a6420);
  border-radius: 2px;
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--paper-color) 72%, white) 0%,
    var(--paper-color) 100%
  );
  box-shadow:
    0 14px 34px rgba(40, 30, 8, 0.22),
    0 2px 5px rgba(40, 30, 8, 0.14);
  color: var(--ink-color);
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
  background: linear-gradient(
    135deg,
    transparent 50%,
    color-mix(in srgb, var(--paper-color) 78%, #7a6420) 51%
  );
  border-bottom-right-radius: 2px;
  box-shadow: -2px -2px 3px rgba(80, 60, 10, 0.14);
}

.note-fastener {
  position: absolute;
  z-index: 2;
  pointer-events: none;
}

.note-fastener-tape {
  top: -9px;
  width: 64px;
  height: 19px;
  background: color-mix(in srgb, var(--fastener-color) 72%, transparent);
  box-shadow: 0 1px 3px rgba(40, 30, 8, 0.18);
  transform: rotate(1.2deg);
  backdrop-filter: blur(1px);
}

.note-fastener-pin,
.note-fastener-clip {
  top: -13px;
  width: 28px;
  height: 28px;
  color: var(--fastener-color);
  filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.4));
}

.note-sticker.is-above .note-fastener-tape {
  top: auto;
  bottom: -9px;
}

.note-sticker.is-above .note-fastener-pin,
.note-sticker.is-above .note-fastener-clip {
  top: auto;
  bottom: -13px;
  transform: rotate(180deg);
}

.note-sticker-time {
  color: color-mix(in srgb, var(--ink-color) 62%, transparent);
  font-size: 10.5px;
  letter-spacing: 0.02em;
}

.note-sticker-text {
  flex: 1;
  margin: 8px 0 12px;
  min-height: 38px;
  color: var(--ink-color);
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
  color: color-mix(in srgb, var(--ink-color) 72%, transparent);
  font-size: 11px;
  cursor: pointer;
}

.note-sticker-actions button:hover {
  background: color-mix(in srgb, var(--ink-color) 12%, transparent);
}

.note-sticker-actions button.danger {
  color: var(--danger-color);
}

.note-sticker-actions button.danger:hover {
  background: color-mix(in srgb, var(--danger-color) 12%, transparent);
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
