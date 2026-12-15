import type { SessionState } from '@shared/types'

export function touchRecent(recent: string[], path: string, limit = 12): string[] {
  if (!path) return [...recent]
  const key = path.replace(/\//g, '\\').toLowerCase()
  const next = recent.filter((item) => item.replace(/\//g, '\\').toLowerCase() !== key)
  return [path, ...next].slice(0, limit)
}

export function sessionFromTabs(paths: string[], activePath: string | null): SessionState {
  return {
    tabs: [...paths],
    active: activePath
  }
}

export function copySession(session: SessionState): SessionState {
  return {
    tabs: [...session.tabs],
    active: session.active
  }
}

export function isSameSession(a: SessionState, b: SessionState): boolean {
  return (
    a.active === b.active &&
    a.tabs.length === b.tabs.length &&
    a.tabs.every((path, index) => path === b.tabs[index])
  )
}
