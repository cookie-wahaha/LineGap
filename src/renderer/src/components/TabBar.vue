<script setup lang="ts">
import { ref } from 'vue'
import { Plus, X } from '@lucide/vue'
import type { Tab } from '../stores/tabs'

defineProps<{
  tabs: Tab[]
  activeId: string | null
}>()

const emit = defineEmits<{
  (event: 'activate', id: string): void
  (event: 'close', id: string): void
  (event: 'new-text'): void
  (event: 'menu', id: string, x: number, y: number): void
  (event: 'reorder', dragId: string, targetId: string, position: 'before' | 'after'): void
}>()

const draggingId = ref<string | null>(null)
const dropTarget = ref<{ id: string; position: 'before' | 'after' } | null>(null)

function handleAuxClick(event: MouseEvent, id: string): void {
  if (event.button !== 1) return
  event.preventDefault()
  emit('close', id)
}

function handleContextMenu(event: MouseEvent, id: string): void {
  event.preventDefault()
  event.stopPropagation()
  emit('menu', id, event.clientX, event.clientY)
}

function isDirty(tab: Tab): boolean {
  return tab.content !== tab.savedContent || JSON.stringify(tab.notes) !== JSON.stringify(tab.savedNotes)
}

function resetDrag(): void {
  draggingId.value = null
  dropTarget.value = null
}

function handleDragStart(event: DragEvent, id: string): void {
  if ((event.target as HTMLElement | null)?.closest('.tab-close')) {
    event.preventDefault()
    return
  }
  draggingId.value = id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }
}

function handleDragOver(event: DragEvent, id: string): void {
  if (!draggingId.value || draggingId.value === id) {
    dropTarget.value = null
    return
  }

  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const position: 'before' | 'after' =
    event.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
  dropTarget.value = { id, position }
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}

function handleDrop(event: DragEvent, id: string): void {
  event.preventDefault()
  const dragId = draggingId.value
  const target = dropTarget.value
  if (dragId && target && dragId !== id) {
    emit('reorder', dragId, target.id, target.position)
  }
  resetDrag()
}
</script>

<template>
  <div class="tabbar" role="tablist" aria-label="打开的文档">
    <div
      v-for="tab in tabs"
      :key="tab.id"
      class="tab"
      :class="{
        active: tab.id === activeId,
        dragging: tab.id === draggingId,
        'drop-before': dropTarget?.id === tab.id && dropTarget.position === 'before',
        'drop-after': dropTarget?.id === tab.id && dropTarget.position === 'after'
      }"
      role="tab"
      :aria-selected="tab.id === activeId"
      :title="tab.path ?? tab.name"
      tabindex="0"
      draggable="true"
      @click="emit('activate', tab.id)"
      @keydown.enter="emit('activate', tab.id)"
      @auxclick="handleAuxClick($event, tab.id)"
      @contextmenu="handleContextMenu($event, tab.id)"
      @dragstart="handleDragStart($event, tab.id)"
      @dragover="handleDragOver($event, tab.id)"
      @drop="handleDrop($event, tab.id)"
      @dragend="resetDrag"
    >
      <span class="tab-name">{{ tab.name }}</span>
      <span
        v-if="isDirty(tab)"
        class="tab-dirty"
        aria-label="有未保存的修改"
        title="有未保存的修改"
      ></span>
      <button
        class="tab-close"
        type="button"
        draggable="false"
        aria-label="关闭标签"
        title="关闭标签 (Ctrl+W)"
        @click.stop="emit('close', tab.id)"
      >
        <X :size="13" />
      </button>
    </div>
    <button
      class="tab-add"
      type="button"
      role="presentation"
      aria-label="新建文本笔记"
      title="新建文本笔记 (Ctrl+Shift+N)"
      @click="emit('new-text')"
    >
      <Plus :size="15" />
    </button>
  </div>
</template>
