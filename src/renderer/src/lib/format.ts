export type FormatterLanguage =
  | 'java'
  | 'python'
  | 'sql'
  | 'javascript'
  | 'typescript'
  | 'json'
  | 'html'
  | 'css'

interface WorkerResponse {
  id: number
  ok: boolean
  formatted?: string
  error?: string
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<
  number,
  {
    resolve: (value: string) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
>()

function ensureWorker(): Worker {
  if (worker) return worker

  worker = new Worker(new URL('../workers/formatter.worker.ts', import.meta.url), {
    type: 'module'
  })

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const request = pending.get(event.data.id)
    if (!request) return
    clearTimeout(request.timer)
    pending.delete(event.data.id)

    if (event.data.ok && typeof event.data.formatted === 'string') {
      request.resolve(event.data.formatted)
    } else {
      request.reject(new Error(event.data.error ?? '格式化失败'))
    }
  }

  worker.onerror = (event) => {
    const error = new Error(event.message || '格式化进程异常')
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(error)
    }
    pending.clear()
    worker?.terminate()
    worker = null
  }

  return worker
}

export function formatDocument(language: string, content: string): Promise<string> {
  const target = ensureWorker()
  const id = nextId++

  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('格式化超时'))
    }, 30000)

    pending.set(id, { resolve, reject, timer })
    target.postMessage({ id, language, content })
  })
}
