<script setup lang="ts">
import { toastStore } from '../stores/toasts'
</script>

<template>
  <TransitionGroup name="toast" tag="div" class="toast-stack">
    <div
      v-for="toast in toastStore.toasts"
      :key="toast.id"
      class="toast"
      :class="toast.type"
      role="status"
    >
      {{ toast.message }}
    </div>
  </TransitionGroup>
</template>
