<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { X } from '@lucide/vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const groups = [
  {
    title: '文件',
    items: [
      ['新建 Markdown', 'Ctrl+N'],
      ['新建文本笔记', 'Ctrl+Shift+N'],
      ['打开文件', 'Ctrl+O'],
      ['保存', 'Ctrl+S'],
      ['另存为', 'Ctrl+Shift+S'],
      ['关闭标签', 'Ctrl+W'],
      ['切换标签', 'Ctrl+Tab / Ctrl+Shift+Tab']
    ]
  },
  {
    title: '编辑与阅读',
    items: [
      ['查看 / 编辑（Markdown）', 'Ctrl+E'],
      ['格式化代码', 'Shift+Alt+F'],
      ['放大字号', 'Ctrl+='],
      ['缩小字号', 'Ctrl+-'],
      ['重置字号', 'Ctrl+0'],
      ['完成编辑 / 关闭浮层', 'Esc']
    ]
  },
  {
    title: '窗口',
    items: [
      ['全屏', 'F11'],
      ['快捷键帮助', 'F1']
    ]
  }
]

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' || event.key === 'F1') {
    event.preventDefault()
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal shortcuts-modal" role="dialog" aria-modal="true" aria-label="快捷键">
      <header class="shortcuts-header">
        <h3>快捷键</h3>
        <button class="icon-only" type="button" title="关闭" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>
      <div class="shortcuts-body">
        <section v-for="group in groups" :key="group.title" class="shortcuts-group">
          <h4>{{ group.title }}</h4>
          <div v-for="[label, key] in group.items" :key="key" class="shortcut-row">
            <span>{{ label }}</span>
            <kbd>{{ key }}</kbd>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
