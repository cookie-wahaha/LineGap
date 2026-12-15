<script setup lang="ts">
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
}>()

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
</script>

<template>
  <div class="tabbar" role="tablist" aria-label="打开的文档">
    <div
      v-for="tab in tabs"
      :key="tab.id"
      class="tab"
      :class="{ active: tab.id === activeId }"
      role="tab"
      :aria-selected="tab.id === activeId"
      :title="tab.path ?? tab.name"
      tabindex="0"
      @click="emit('activate', tab.id)"
      @keydown.enter="emit('activate', tab.id)"
      @auxclick="handleAuxClick($event, tab.id)"
      @contextmenu="handleContextMenu($event, tab.id)"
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
