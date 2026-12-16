<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import {
  Check,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Palette,
  X
} from '@lucide/vue'
import type {
  AppSettings,
  FontFamilySetting,
  NoteFastenerStyle,
  ThemeMeta
} from '@shared/types'
import SliderRow from './SliderRow.vue'

const props = defineProps<{
  settings: AppSettings
  themes: ThemeMeta[]
  selectedThemeId: string
  version: string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'update', patch: Partial<AppSettings>): void
  (event: 'select-theme', id: string): void
  (event: 'import-dir'): void
  (event: 'import-css'): void
  (event: 'open-folder'): void
  (event: 'open-default-apps'): void
  (event: 'refresh-integration'): void
  (event: 'reset-notes'): void
  (event: 'reset'): void
}>()

const fastenerStyles: Array<{ id: NoteFastenerStyle; label: string }> = [
  { id: 'tape', label: '胶带' },
  { id: 'pin', label: '图钉' },
  { id: 'clip', label: '回形针' },
  { id: 'none', label: '无' }
]

function updateNoteColor(
  key: 'noteHighlightColor' | 'noteTapeColor' | 'notePaperColor',
  event: Event
): void {
  const value = (event.target as HTMLInputElement).value
  if (key === 'noteHighlightColor') emit('update', { noteHighlightColor: value })
  else if (key === 'noteTapeColor') emit('update', { noteTapeColor: value })
  else emit('update', { notePaperColor: value })
}

function swatches(theme: ThemeMeta): [string, string, string] {
  return (
    theme.swatch ??
    (theme.dark
      ? ['#17191d', '#c9ccd1', '#7aa2f7']
      : ['#ffffff', '#333333', '#1980e6'])
  )
}

function updateFontFamily(event: Event): void {
  emit('update', {
    fontFamily: (event.target as HTMLSelectElement).value as FontFamilySetting
  })
}

function updateRestoreSession(event: Event): void {
  emit('update', { restoreSession: (event.target as HTMLInputElement).checked })
}

function updateAutoSave(event: Event): void {
  emit('update', { autoSave: (event.target as HTMLInputElement).checked })
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">
      <header class="settings-header">
        <h3>设置</h3>
        <button class="icon-only" type="button" title="关闭" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>

      <div class="settings-scroll">
        <section class="settings-section">
          <div class="settings-section-title">
            <span><Palette :size="15" /> 外观</span>
            <div class="settings-inline-actions">
              <button class="text-action" type="button" @click="emit('import-dir')">
                <FolderPlus :size="13" /> 导入文件夹
              </button>
              <button class="text-action" type="button" @click="emit('import-css')">
                <FilePlus2 :size="13" /> 导入 CSS
              </button>
              <button class="text-action" type="button" @click="emit('open-folder')">
                <FolderOpen :size="13" /> 主题文件夹
              </button>
            </div>
          </div>

          <div class="settings-theme-grid">
            <button
              v-for="theme in themes"
              :key="theme.id"
              class="settings-theme-card"
              :class="{ selected: theme.id === selectedThemeId }"
              type="button"
              @click="emit('select-theme', theme.id)"
            >
              <span class="settings-theme-preview" aria-hidden="true">
                <i
                  v-for="(color, index) in swatches(theme)"
                  :key="index"
                  :style="{ background: color }"
                ></i>
              </span>
              <span class="settings-theme-name">
                {{ theme.name }}
                <span v-if="theme.source === 'user'" class="theme-tag">自定义</span>
              </span>
              <Check v-if="theme.id === selectedThemeId" :size="14" class="settings-theme-check" />
            </button>
          </div>

          <div class="settings-controls">
            <SliderRow
              label="正文字号"
              :value="settings.fontSize"
              :min="13"
              :max="22"
              suffix="px"
              @update="(value) => emit('update', { fontSize: value })"
            />
            <SliderRow
              label="正文宽度"
              :value="settings.contentWidth"
              :min="640"
              :max="1200"
              :step="20"
              suffix="px"
              @update="(value) => emit('update', { contentWidth: value })"
            />

            <label class="select-row">
              <span class="select-label">正文字体</span>
              <select class="select-input" :value="settings.fontFamily" @change="updateFontFamily">
                <option value="theme">跟随主题</option>
                <option value="system">系统无衬线</option>
                <option value="serif">宋体 / 衬线</option>
                <option value="kai">楷体</option>
              </select>
            </label>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-section-title"><span>阅读与保存</span></div>
          <label class="switch-row">
            <span>
              <span class="switch-title">启动时恢复上次打开的文档</span>
            </span>
            <span class="switch">
              <input
                type="checkbox"
                :checked="settings.restoreSession"
                @change="updateRestoreSession"
              />
              <span class="switch-track"></span>
            </span>
          </label>
          <label class="switch-row" style="margin-top: 14px">
            <span>
              <span class="switch-title">自动保存</span>
            </span>
            <span class="switch">
              <input type="checkbox" :checked="settings.autoSave" @change="updateAutoSave" />
              <span class="switch-track"></span>
            </span>
          </label>
        </section>

        <section class="settings-section">
          <div class="settings-section-title">
            <span>便签</span>
            <div class="settings-inline-actions">
              <button class="text-action" type="button" @click="emit('reset-notes')">
                恢复默认
              </button>
            </div>
          </div>
          <div class="note-color-grid">
            <label class="note-color-row">
              <span>标记颜色</span>
              <input
                type="color"
                :value="settings.noteHighlightColor"
                @input="updateNoteColor('noteHighlightColor', $event)"
              />
            </label>
            <label class="note-color-row">
              <span>固定颜色</span>
              <input
                type="color"
                :value="settings.noteTapeColor"
                @input="updateNoteColor('noteTapeColor', $event)"
              />
            </label>
            <label class="note-color-row">
              <span>便签纸颜色</span>
              <input
                type="color"
                :value="settings.notePaperColor"
                @input="updateNoteColor('notePaperColor', $event)"
              />
            </label>
          </div>
          <div class="fastener-row">
            <label
              v-for="style in fastenerStyles"
              :key="style.id"
              class="fastener-option"
              :class="{ selected: settings.noteFastenerStyle === style.id }"
            >
              <input
                class="fastener-radio"
                type="radio"
                name="note-fastener"
                :value="style.id"
                :checked="settings.noteFastenerStyle === style.id"
                @change="emit('update', { noteFastenerStyle: style.id })"
              />
              <span class="fastener-label">{{ style.label }}</span>
              <span
                class="fastener-preview"
                :style="{
                  '--preview-paper': settings.notePaperColor,
                  '--preview-fastener': settings.noteTapeColor
                }"
              >
                <span class="fastener-paper"></span>
                <span v-if="style.id === 'tape'" class="fastener-tape"></span>
                <svg
                  v-else-if="style.id === 'pin'"
                  class="fastener-pin"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="6" r="4" fill="currentColor" />
                  <path d="M10 9h4l1.6 6h-7.2L10 9Z" fill="currentColor" />
                  <path
                    d="M12 15v7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
                <svg
                  v-else-if="style.id === 'clip'"
                  class="fastener-clip"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
            </label>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-section-title"><span>右键菜单与默认应用</span></div>
          <div class="integration-actions">
            <button class="btn btn-primary" type="button" @click="emit('open-default-apps')">
              去设置默认打开
            </button>
            <button class="btn btn-secondary" type="button" @click="emit('refresh-integration')">
              修复右键 / 打开方式
            </button>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-section-title"><span>关于</span></div>
          <div class="about-row">
            <div>
              <p class="about-name">行隙 LineGap <span class="about-version">v{{ version }}</span></p>
            </div>
            <span class="about-mark" aria-hidden="true">隙</span>
          </div>
        </section>
      </div>

      <footer class="settings-footer">
        <button class="btn btn-ghost" type="button" @click="emit('reset')">恢复默认设置</button>
        <button class="btn btn-primary" type="button" @click="emit('close')">完成</button>
      </footer>
    </div>
  </div>
</template>
