<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { cancelDialog, dialogState, resolveDialog } from '../stores/dialogs'

const current = computed(() => dialogState.current)

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && dialogState.current) {
    event.preventDefault()
    cancelDialog()
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown))
</script>

<template>
  <Transition name="fade">
    <div v-if="current" class="modal-overlay" @click.self="cancelDialog">
      <div class="modal" role="dialog" aria-modal="true" :aria-label="current.title">
        <h3>{{ current.title }}</h3>
        <p v-if="current.message" class="modal-message">{{ current.message }}</p>
        <ul v-if="current.details?.length" class="modal-details">
          <li v-for="item in current.details" :key="item">{{ item }}</li>
        </ul>
        <div class="modal-actions">
          <button
            v-for="button in current.buttons"
            :key="String(button.value)"
            class="btn"
            :class="`btn-${button.tone ?? 'ghost'}`"
            type="button"
            @click="resolveDialog(button.value)"
          >
            {{ button.label }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>
