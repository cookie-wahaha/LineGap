<script setup lang="ts">
import { AlertTriangle, RotateCw } from '@lucide/vue'
import type { Tab } from '../stores/tabs'

defineProps<{
  tab: Tab
}>()

const emit = defineEmits<{
  (event: 'reload'): void
  (event: 'keep'): void
}>()
</script>

<template>
  <div class="external-banner">
    <AlertTriangle :size="15" class="external-icon" />
    <span class="external-text">
      <strong>{{ tab.name }}</strong> 已在行隙之外更新或被删除。
    </span>
    <div class="external-actions">
      <button class="external-btn" type="button" @click="emit('reload')">
        <RotateCw :size="13" /> 重新加载（丢弃修改）
      </button>
      <button class="external-btn quiet" type="button" @click="emit('keep')">保留当前</button>
    </div>
  </div>
</template>

<style scoped>
.external-banner {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 0 0 auto;
  padding: 7px 14px;
  border-bottom: 1px solid #ecd9a4;
  background: #fff8e1;
  color: #705318;
  font-size: 11.5px;
}

.external-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.external-text strong {
  font-weight: 600;
}

.external-icon {
  flex: 0 0 auto;
  color: #b78117;
}

.external-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.external-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: 1px solid #e1c98a;
  border-radius: 5px;
  background: #fffdf6;
  color: #705318;
  font-size: 10.5px;
  cursor: pointer;
}

.external-btn:hover {
  background: #fff3cc;
}

.external-btn.quiet {
  border-color: transparent;
  background: transparent;
  color: #8a6d3b;
}

.external-btn.quiet:hover {
  background: #fff3cc;
}

:global(.is-dark) .external-banner {
  border-bottom-color: #4d4024;
  background: #2d2718;
  color: #e0c98a;
}

:global(.is-dark) .external-icon {
  color: #d7a83a;
}

:global(.is-dark) .external-btn {
  border-color: #5a4a26;
  background: #332c1b;
  color: #e0c98a;
}

:global(.is-dark) .external-btn:hover {
  background: #40361f;
}

:global(.is-dark) .external-btn.quiet {
  border-color: transparent;
  background: transparent;
}
</style>
