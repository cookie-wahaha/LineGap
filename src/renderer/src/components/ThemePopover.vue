<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import {
  Check,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Palette,
  RefreshCw,
  X
} from '@lucide/vue'
import type { ThemeMeta } from '@shared/types'

defineProps<{
  themes: ThemeMeta[]
  selectedId: string
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'close'): void
  (event: 'import-dir'): void
  (event: 'import-css'): void
  (event: 'open-folder'): void
  (event: 'reload'): void
}>()

function swatches(theme: ThemeMeta): [string, string, string] {
  return (
    theme.swatch ??
    (theme.dark
      ? ['#17191d', '#c9ccd1', '#7aa2f7']
      : ['#ffffff', '#333333', '#1980e6'])
  )
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="theme-overlay" @click.self="emit('close')">
    <div class="theme-popover" role="dialog" aria-label="预览主题">
      <header class="theme-popover-header">
        <span class="theme-popover-title"><Palette :size="15" /> 预览主题</span>
        <button class="icon-only" type="button" title="关闭" @click="emit('close')">
          <X :size="15" />
        </button>
      </header>

      <div class="theme-list">
        <button
          v-for="theme in themes"
          :key="theme.id"
          class="theme-item"
          :class="{ selected: theme.id === selectedId }"
          type="button"
          @click="emit('select', theme.id)"
        >
          <span class="theme-swatches" aria-hidden="true">
            <span
              v-for="(color, index) in swatches(theme)"
              :key="index"
              :style="{ background: color }"
            ></span>
          </span>
          <span class="theme-copy">
            <span class="theme-name">
              {{ theme.name }}
              <span v-if="theme.source === 'user'" class="theme-tag">自定义</span>
            </span>
          </span>
          <Check v-if="theme.id === selectedId" class="theme-check" :size="15" />
        </button>
      </div>

      <div class="theme-actions">
        <button class="popover-action" type="button" @click="emit('import-dir')">
          <FolderPlus :size="14" /> 导入文件夹
        </button>
        <button class="popover-action" type="button" @click="emit('import-css')">
          <FilePlus2 :size="14" /> 导入 CSS
        </button>
        <button class="popover-action" type="button" @click="emit('open-folder')">
          <FolderOpen :size="14" /> 主题文件夹
        </button>
        <button class="popover-action" type="button" @click="emit('reload')">
          <RefreshCw :size="14" /> 刷新
        </button>
      </div>
    </div>
  </div>
</template>
