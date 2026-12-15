interface WorkerRequest {
  id: number
  language: string
  content: string
}

interface WorkerResponse {
  id: number
  ok: boolean
  formatted?: string
  error?: string
}

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: WorkerResponse) => void
}

async function formatJava(source: string): Promise<string> {
  const { format } = await import('@scalar/java-fmt')
  return format(source)
}

async function formatPython(source: string): Promise<string> {
  const ruff = await import('@wasm-fmt/ruff_fmt/vite')
  await ruff.default()
  return ruff.format(source, 'main.py')
}

async function formatSql(source: string): Promise<string> {
  const { format } = await import('sql-formatter')
  return format(source, {
    language: 'sql',
    tabWidth: 2,
    keywordCase: 'upper'
  })
}

async function formatPrettier(source: string, language: string): Promise<string> {
  const [prettier, babel, estree, typescript, html, postcss] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
    import('prettier/plugins/typescript'),
    import('prettier/plugins/html'),
    import('prettier/plugins/postcss')
  ])

  const parser: Record<string, string> = {
    javascript: 'babel',
    typescript: 'typescript',
    json: 'json',
    html: 'html',
    css: 'css'
  }

  return prettier.format(source, {
    parser: parser[language] ?? 'babel',
    plugins: [babel, estree, typescript, html, postcss],
    printWidth: 100
  })
}

async function formatCode(language: string, content: string): Promise<string> {
  switch (language) {
    case 'java':
      return formatJava(content)
    case 'python':
      return formatPython(content)
    case 'sql':
      return formatSql(content)
    case 'javascript':
    case 'typescript':
    case 'json':
    case 'html':
    case 'css':
      return formatPrettier(content, language)
    default:
      throw new Error('该语言暂不支持格式化')
  }
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, language, content } = event.data
  try {
    const formatted = await formatCode(language, content)
    scope.postMessage({ id, ok: true, formatted })
  } catch (error) {
    scope.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    })
  }
}
