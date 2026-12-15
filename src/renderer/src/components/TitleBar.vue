<script setup lang="ts">
import { FolderOpen, Menu as MenuIcon, Palette, Pencil, Eye, Settings } from '@lucide/vue'

defineProps<{
  hasActiveTab: boolean
  canEdit: boolean
  showEdit: boolean
  isEditing: boolean
}>()

defineEmits<{
  (event: 'open'): void
  (event: 'edit'): void
  (event: 'theme'): void
  (event: 'settings'): void
  (event: 'menu'): void
}>()
</script>

<template>
  <header class="titlebar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true"><span class="brand-fold"></span></span>
      <span class="brand-name">行隙</span>
    </div>

    <div class="titlebar-drag"></div>

    <div class="titlebar-actions">
      <button class="icon-button" type="button" title="菜单" @click="$emit('menu')">
        <MenuIcon :size="15" />
        <span>菜单</span>
      </button>
      <button class="icon-button" type="button" title="打开文件 (Ctrl+O)" @click="$emit('open')">
        <FolderOpen :size="15" />
        <span>打开</span>
      </button>
      <button
        v-if="hasActiveTab && showEdit"
        class="icon-button"
        type="button"
        :disabled="!canEdit && !isEditing"
        :title="isEditing ? '退出编辑 (Ctrl+E)' : '编辑当前文档 (Ctrl+E)'"
        @click="$emit('edit')"
      >
        <Eye v-if="isEditing" :size="15" />
        <Pencil v-else :size="15" />
        <span>{{ isEditing ? '查看' : '编辑' }}</span>
      </button>
      <button class="icon-button" type="button" title="切换预览主题" @click="$emit('theme')">
        <Palette :size="15" />
        <span>主题</span>
      </button>
      <button class="icon-button" type="button" title="设置" @click="$emit('settings')">
        <Settings :size="15" />
        <span>设置</span>
      </button>
    </div>
  </header>
</template>
