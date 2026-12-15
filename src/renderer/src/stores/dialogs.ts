import { reactive } from 'vue'

export type DialogTone = 'primary' | 'danger' | 'ghost'

export interface DialogButton<T = string> {
  label: string
  value: T
  tone?: DialogTone
}

export interface DialogConfig<T = string> {
  title: string
  message?: string
  details?: string[]
  buttons: Array<DialogButton<T>>
  cancelValue?: T
}

interface ActiveDialog {
  title: string
  message?: string
  details?: string[]
  buttons: Array<DialogButton<unknown>>
  cancelValue?: unknown
  resolve: (value: unknown) => void
}

export const dialogState = reactive<{ current: ActiveDialog | null }>({
  current: null
})

export function chooseDialog<T = string>(config: DialogConfig<T>): Promise<T> {
  return new Promise<T>((resolve) => {
    dialogState.current = {
      title: config.title,
      message: config.message,
      details: config.details,
      buttons: config.buttons as Array<DialogButton<unknown>>,
      cancelValue: config.cancelValue,
      resolve: resolve as (value: unknown) => void
    }
  })
}

export function resolveDialog(value: unknown): void {
  const dialog = dialogState.current
  if (!dialog) return
  dialogState.current = null
  dialog.resolve(value)
}

export function cancelDialog(): void {
  const dialog = dialogState.current
  if (!dialog) return
  const fallback = dialog.cancelValue ?? dialog.buttons[dialog.buttons.length - 1]?.value
  resolveDialog(fallback)
}
