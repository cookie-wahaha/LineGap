import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { AppSettings } from '@shared/types'
import { createSettingsStore } from '@renderer/stores/settings'

function fakeApi() {
  const initial = structuredClone(DEFAULT_SETTINGS)
  const set = vi.fn(async (patch: Partial<AppSettings>) => {
    Object.assign(initial, patch)
    return structuredClone(initial)
  })
  return {
    api: {
      settings: {
        get: vi.fn(async () => structuredClone(initial)),
        set
      }
    },
    set
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('renderer settings store', () => {
  it('加载设置', async () => {
    const { api } = fakeApi()
    const store = createSettingsStore(api)
    await store.load()
    expect(store.settings.theme).toBe('classic')
    expect(store.settings.fontSize).toBe(15)
  })

  it('修改后防抖保存', async () => {
    vi.useFakeTimers()
    const { api, set } = fakeApi()
    const store = createSettingsStore(api)
    await store.load()

    store.patch({ fontSize: 18 })
    store.patch({ contentWidth: 1000 })
    expect(set).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(300)
    expect(set).toHaveBeenCalledOnce()
    expect(set).toHaveBeenCalledWith({ fontSize: 18, contentWidth: 1000 })
    expect(store.settings.fontSize).toBe(18)
  })

  it('flush 立即发送待保存内容', async () => {
    const { api, set } = fakeApi()
    const store = createSettingsStore(api)
    await store.load()

    store.patch({ theme: 'paper' })
    await store.flush()
    expect(set).toHaveBeenCalledWith({ theme: 'paper' })
  })

  it('加载失败时保持默认值', async () => {
    const set = vi.fn()
    const store = createSettingsStore({
      settings: {
        get: vi.fn(async () => {
          throw new Error('boom')
        }),
        set
      }
    })
    await store.load()
    expect(store.settings).toEqual(DEFAULT_SETTINGS)
  })
})
