export function extractFilePaths(
  argv: string[],
  isExistingFile: (path: string) => boolean
): string[] {
  const result: string[] = []
  const seen = new Set<string>()

  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue
    if (!isExistingFile(arg)) continue
    if (seen.has(arg)) continue
    seen.add(arg)
    result.push(arg)
  }

  return result
}

export interface RawLaunchIntent {
  kind: 'markdown' | 'text'
  dir: string | null
}

function intentKind(value: string | undefined): 'markdown' | 'text' | null {
  if (value === 'markdown' || value === 'md') return 'markdown'
  if (value === 'text' || value === 'txt' || value === 'note') return 'text'
  return null
}

export function extractShellNewPath(argv: string[]): string | null {
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--shell-new' || arg === '-sn') {
      const value = argv[index + 1]
      return value && !value.startsWith('-') ? value : null
    }
    if (arg.startsWith('--shell-new=')) {
      return arg.slice('--shell-new='.length) || null
    }
  }
  return null
}

export function extractLaunchIntent(argv: string[]): RawLaunchIntent | null {
  let kind: 'markdown' | 'text' | null = null
  let dir: string | null = null

  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index]

    if (arg === '--new' || arg === '-n') {
      kind = intentKind(argv[index + 1])
      if (kind) index += 1
      continue
    }

    if (arg.startsWith('--new=')) {
      kind = intentKind(arg.slice('--new='.length))
      continue
    }

    if (arg === '--dir' || arg === '-d') {
      dir = argv[index + 1] ?? null
      if (dir) index += 1
      continue
    }

    if (arg.startsWith('--dir=')) {
      dir = arg.slice('--dir='.length)
    }
  }

  if (!kind) return null
  return { kind, dir }
}
