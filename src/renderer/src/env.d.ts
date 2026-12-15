/// <reference types="vite/client" />

import type { LineGapApi } from '@shared/types'

declare global {
  interface Window {
    api: LineGapApi
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module '*.css?inline' {
  const css: string
  export default css
}

export {}
