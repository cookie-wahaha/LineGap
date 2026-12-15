import { computed, ref } from 'vue'
import type { LineGapApi, ThemeMeta } from '@shared/types'

type ThemesApi = Pick<LineGapApi, 'themes'>

export function createThemesStore(api: ThemesApi) {
  const themes = ref<ThemeMeta[]>([])
  const selectedId = ref('classic')

  const current = computed(
    () =>
      themes.value.find((theme) => theme.id === selectedId.value) ??
      themes.value.find((theme) => theme.id === 'classic') ??
      themes.value[0] ??
      null
  )

  const builtinThemes = computed(() => themes.value.filter((theme) => theme.source === 'builtin'))
  const userThemes = computed(() => themes.value.filter((theme) => theme.source === 'user'))

  async function load(): Promise<void> {
    const result = await api.themes.list()
    if (result.ok) {
      themes.value = result.data
    } else {
      throw new Error(result.error.message)
    }
  }

  function select(id: string): void {
    if (themes.value.some((theme) => theme.id === id)) {
      selectedId.value = id
    }
  }

  async function importDir(): Promise<ThemeMeta | null> {
    const result = await api.themes.importDir()
    if (!result.ok) throw new Error(result.error.message)
    await load()
    if (result.data) select(result.data.id)
    return result.data
  }

  async function importCss(): Promise<ThemeMeta | null> {
    const result = await api.themes.importCss()
    if (!result.ok) throw new Error(result.error.message)
    await load()
    if (result.data) select(result.data.id)
    return result.data
  }

  async function reload(): Promise<void> {
    await load()
  }

  async function openFolder(): Promise<void> {
    await api.themes.openFolder()
  }

  return {
    themes,
    selectedId,
    current,
    builtinThemes,
    userThemes,
    load,
    select,
    importDir,
    importCss,
    reload,
    openFolder
  }
}

export type ThemesStore = ReturnType<typeof createThemesStore>
