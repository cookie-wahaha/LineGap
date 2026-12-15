<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import {
  FilePlus2,
  FolderOpen,
  Save,
  SaveAll,
  History,
  NotebookPen,
  WandSparkles,
  Palette,
  Settings,
  Keyboard,
  LogOut,
  Trash2,
  X
} from '@lucide/vue'

defineProps<{
  hasTab: boolean
  canFormat: boolean
  hasNotes: boolean
  hasHistory: boolean
}>()

const emit = defineEmits<{
  (event: 'new-markdown'): void
  (event: 'new-text'): void
  (event: 'open'): void
  (event: 'save'): void
  (event: 'save-as'): void
  (event: 'history'): void
  (event: 'notes-summary'): void
  (event: 'notes-clear'): void
  (event: 'format'): void
  (event: 'theme'): void
  (event: 'settings'): void
  (event: 'help'): void
  (event: 'quit'): void
  (event: 'close'): void
}>()

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="app-menu-overlay" @click.self="emit('close')">
    <div class="app-menu" role="menu">
      <header class="app-menu-header">
        <span>菜单</span>
        <button class="icon-only" type="button" title="关闭" @click="emit('close')">
          <X :size="15" />
        </button>
      </header>

      <div class="app-menu-group">
        <span class="app-menu-label">文件</span>
        <button class="app-menu-item" type="button" @click="emit('new-markdown')">
          <FilePlus2 :size="14" /><span>新建 Markdown</span><kbd>Ctrl+N</kbd>
        </button>
        <button class="app-menu-item" type="button" @click="emit('new-text')">
          <NotebookPen :size="14" /><span>新建文本笔记</span><kbd>Ctrl+Shift+N</kbd>
        </button>
        <button class="app-menu-item" type="button" @click="emit('open')">
          <FolderOpen :size="14" /><span>打开文件</span><kbd>Ctrl+O</kbd>
        </button>
        <button class="app-menu-item" type="button" :disabled="!hasTab" @click="emit('save')">
          <Save :size="14" /><span>保存</span><kbd>Ctrl+S</kbd>
        </button>
        <button class="app-menu-item" type="button" :disabled="!hasTab" @click="emit('save-as')">
          <SaveAll :size="14" /><span>另存为…</span><kbd>Ctrl+Shift+S</kbd>
        </button>
        <button class="app-menu-item" type="button" @click="emit('quit')">
          <LogOut :size="14" /><span>退出</span>
        </button>
      </div>

      <div class="app-menu-group">
        <span class="app-menu-label">工具</span>
        <button class="app-menu-item" type="button" :disabled="!hasTab || !hasHistory" @click="emit('history')">
          <History :size="14" /><span>历史版本…</span>
        </button>
        <button class="app-menu-item" type="button" :disabled="!hasTab || !hasNotes" @click="emit('notes-summary')">
          <NotebookPen :size="14" /><span>笔记归档</span>
        </button>
        <button
          class="app-menu-item danger"
          type="button"
          :disabled="!hasTab || !hasNotes"
          @click="emit('notes-clear')"
        >
          <Trash2 :size="14" /><span>一键清除笔记</span>
        </button>
        <button class="app-menu-item" type="button" :disabled="!hasTab || !canFormat" @click="emit('format')">
          <WandSparkles :size="14" /><span>格式化文档</span><kbd>Shift+Alt+F</kbd>
        </button>
      </div>

      <div class="app-menu-group">
        <span class="app-menu-label">查看</span>
        <button class="app-menu-item" type="button" @click="emit('theme')">
          <Palette :size="14" /><span>切换主题</span>
        </button>
        <button class="app-menu-item" type="button" @click="emit('settings')">
          <Settings :size="14" /><span>设置</span>
        </button>
      </div>

      <div class="app-menu-group">
        <span class="app-menu-label">帮助</span>
        <button class="app-menu-item" type="button" @click="emit('help')">
          <Keyboard :size="14" /><span>快捷键</span><kbd>F1</kbd>
        </button>
      </div>
    </div>
  </div>
</template>
