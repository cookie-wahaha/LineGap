<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { History, X } from '@lucide/vue'
import type { HistoryVersionMeta } from '@shared/types'

defineProps<{
  fileName: string
  versions: HistoryVersionMeta[]
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'open', version: HistoryVersionMeta): void
}>()

function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN')
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal history-modal" role="dialog" aria-modal="true" aria-label="历史版本">
      <header class="history-header">
        <div>
          <h3>历史版本</h3>
          <p>{{ fileName }}</p>
        </div>
        <button class="icon-only" type="button" title="关闭" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>

      <div class="history-list">
        <button
          v-for="version in versions"
          :key="version.id"
          class="history-item"
          type="button"
          @click="emit('open', version)"
        >
          <History :size="15" class="history-icon" />
          <span class="history-time">{{ formatTime(version.savedAt) }}</span>
          <span class="history-size">{{ formatSize(version.size) }}</span>
          <span class="history-reason">
            {{ version.reason === 'auto' ? '自动' : version.reason === 'close' ? '关闭' : '手动' }}
          </span>
        </button>
      </div>
    </div>
  </div>
</template>
