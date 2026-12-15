<script setup lang="ts">
import { computed } from 'vue'
import { dirName, fileName } from '@shared/paths'

const props = defineProps<{
  version: string
  recent: string[]
}>()

defineEmits<{
  (event: 'open'): void
  (event: 'open-recent', path: string): void
  (event: 'new-markdown'): void
  (event: 'new-text'): void
}>()

const recentItems = computed(() =>
  props.recent.slice(0, 6).map((path) => ({
    path,
    name: fileName(path),
    dir: dirName(path)
  }))
)
</script>

<template>
  <div class="empty-state">
    <div class="empty-logo" aria-hidden="true">
      <span class="empty-logo-page"></span>
      <span class="empty-logo-drop"></span>
    </div>
    <h1>行隙</h1>
    <div class="empty-actions">
      <button class="btn btn-primary" type="button" @click="$emit('open')">打开文件</button>
      <button class="btn btn-secondary" type="button" @click="$emit('new-markdown')">
        新建 Markdown
      </button>
      <button class="btn btn-ghost" type="button" @click="$emit('new-text')">新建文本笔记</button>
    </div>
    <div v-if="recentItems.length" class="recent-box">
      <p class="recent-title">最近打开</p>
      <button
        v-for="item in recentItems"
        :key="item.path"
        class="recent-item"
        type="button"
        :title="item.path"
        @click="$emit('open-recent', item.path)"
      >
        <span class="recent-name">{{ item.name }}</span>
        <span class="recent-dir">{{ item.dir }}</span>
      </button>
    </div>

    <p class="empty-version">v{{ version }}</p>
  </div>
</template>
