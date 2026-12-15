<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    value: number
    min: number
    max: number
    step?: number
    suffix?: string
  }>(),
  {
    step: 1,
    suffix: ''
  }
)

const emit = defineEmits<{
  (event: 'update', value: number): void
}>()

function handleInput(event: Event): void {
  emit('update', Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <label class="slider-row">
    <span class="slider-label">{{ label }}</span>
    <input
      class="slider-input"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      :value="value"
      @input="handleInput"
    />
    <span class="slider-value">{{ value }}{{ suffix }}</span>
  </label>
</template>

<style scoped>
.slider-row {
  display: grid;
  grid-template-columns: 82px 1fr 52px;
  align-items: center;
  gap: 12px;
  min-height: 36px;
}

.slider-label {
  color: var(--chrome-fg);
  font-size: 13px;
}

.slider-value {
  color: var(--chrome-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.slider-input {
  width: 100%;
  height: 20px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}
</style>
