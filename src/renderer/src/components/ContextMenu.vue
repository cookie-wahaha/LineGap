<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { MenuItem } from '../lib/menu'

const props = defineProps<{
  x: number
  y: number
  items: MenuItem[]
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'close'): void
}>()

const menuEl = ref<HTMLDivElement | null>(null)
const position = ref({ x: props.x, y: props.y })

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  }
}

onMounted(() => {
  const menu = menuEl.value
  if (menu) {
    const rect = menu.getBoundingClientRect()
    position.value = {
      x: Math.max(8, Math.min(props.x, window.innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(props.y, window.innerHeight - rect.height - 8))
    }
  }
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="context-overlay" @mousedown.self="emit('close')" @contextmenu.prevent="emit('close')">
    <div
      ref="menuEl"
      class="context-menu"
      role="menu"
      :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    >
      <button
        v-for="item in items"
        :key="item.id"
        class="context-item"
        :class="{ danger: item.danger }"
        :disabled="item.disabled"
        type="button"
        role="menuitem"
        @click="emit('select', item.id)"
      >
        <span>{{ item.label }}</span>
        <kbd v-if="item.shortcut">{{ item.shortcut }}</kbd>
      </button>
    </div>
  </div>
</template>

<style scoped>
.context-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
}

.context-menu {
  position: fixed;
  min-width: 190px;
  padding: 5px;
  border: 1px solid var(--chrome-border);
  border-radius: 9px;
  background: #ffffff;
  box-shadow: 0 14px 40px rgba(15, 20, 30, 0.18);
}

.context-item {
  display: flex;
  align-items: center;
  gap: 18px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--chrome-fg);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.context-item:hover:not(:disabled) {
  background: rgba(20, 24, 31, 0.06);
}

.context-item:disabled {
  opacity: 0.4;
  cursor: default;
}

.context-item.danger {
  color: #b91c1c;
}

.context-item span {
  flex: 1;
}

.context-item kbd {
  color: var(--chrome-muted);
  font-family: inherit;
  font-size: 10px;
}

:global(.is-dark) .context-menu {
  background: #23262c;
}

:global(.is-dark) .context-item:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.08);
}

:global(.is-dark) .context-item.danger {
  color: #fca5a5;
}
</style>
