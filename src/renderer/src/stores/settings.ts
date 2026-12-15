import { reactive } from 'vue'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { AppSettings, LineGapApi } from '@shared/types'

type SettingsApi = Pick<LineGapApi, 'settings'>

export function createSettingsStore(api: SettingsApi) {
  const settings = reactive<AppSettings>(structuredClone(DEFAULT_SETTINGS))
  let pending: Partial<AppSettings> = {}
  let timer: ReturnType<typeof setTimeout> | undefined

  async function load(): Promise<void> {
    try {
      const loaded = await api.settings.get()
      Object.assign(settings, loaded)
    } catch (error) {
      console.error('读取设置失败', error)
    }
  }

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }

    if (Object.keys(pending).length === 0) return

    const payload = pending
    pending = {}

    try {
      await api.settings.set(payload)
    } catch (error) {
      console.error('保存设置失败', error)
    }
  }

  function schedule(): void {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      void flush()
    }, 250)
  }

  function patch(partial: Partial<AppSettings>): void {
    Object.assign(settings, partial)
    pending = { ...pending, ...partial }
    schedule()
  }

  return { settings, load, patch, flush }
}

export type SettingsStore = ReturnType<typeof createSettingsStore>
