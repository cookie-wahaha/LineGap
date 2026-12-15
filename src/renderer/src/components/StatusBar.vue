<script setup lang="ts">
import { computed } from 'vue'
import type { Encoding } from '@shared/types'

const props = defineProps<{
  path: string
  encoding: Encoding
  chars: number
  readOnly: boolean
  lastSavedAt: number | null
  lastDraftSavedAt: number | null
  untitled: boolean
}>()

const encodingLabel = computed(() => {
  const labels: Record<Encoding, string> = {
    utf8: 'UTF-8',
    utf8bom: 'UTF-8 BOM',
    gb18030: 'GB18030',
    utf16le: 'UTF-16 LE',
    utf16be: 'UTF-16 BE',
    utf32le: 'UTF-32 LE',
    utf32be: 'UTF-32 BE'
  }
  return labels[props.encoding]
})

const charLabel = computed(() => `${props.chars.toLocaleString('zh-CN')} 字`)

const saveLabel = computed(() => {
  const time = (value: number | null): string =>
    value ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : ''

  if (props.untitled && props.lastDraftSavedAt) return `草稿已保存 ${time(props.lastDraftSavedAt)}`
  if (props.lastSavedAt) return `已保存 ${time(props.lastSavedAt)}`
  return ''
})
</script>

<template>
  <footer class="statusbar">
    <span class="status-path" :title="path">{{ path }}</span>
    <span class="status-meta">
      <span v-if="saveLabel" class="status-saved">{{ saveLabel }}</span>
      <span v-if="readOnly" class="status-readonly">只读</span>
      <span>{{ charLabel }}</span>
      <span>{{ encodingLabel }}</span>
    </span>
  </footer>
</template>
