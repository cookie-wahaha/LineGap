import { reactive } from 'vue'

export type ToastType = 'info' | 'error'

export interface Toast {
  id: string
  message: string
  type: ToastType
}

export function createToasts() {
  const toasts = reactive<Toast[]>([])
  let nextId = 1

  function remove(id: string): void {
    const index = toasts.findIndex((toast) => toast.id === id)
    if (index >= 0) toasts.splice(index, 1)
  }

  function push(message: string, type: ToastType = 'info', duration = 2800): void {
    const id = String(nextId++)
    toasts.push({ id, message, type })
    globalThis.setTimeout(() => remove(id), duration)
  }

  return { toasts, push, remove }
}

export const toastStore = createToasts()
