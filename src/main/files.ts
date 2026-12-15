import { promises as fs } from 'node:fs'
import type { Stats } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import iconv from 'iconv-lite'
import type {
  DecodedFile,
  Encoding,
  Eol,
  FileErrorCode,
  FileReadResult,
  SaveFileRequest,
  SaveFileResult
} from '@shared/types'

let tempSequence = 0

export class FileOperationError extends Error {
  readonly code: FileErrorCode
  readonly currentMtimeMs?: number

  constructor(code: FileErrorCode, message: string, currentMtimeMs?: number) {
    super(message)
    this.name = 'FileOperationError'
    this.code = code
    this.currentMtimeMs = currentMtimeMs
  }
}

const READ_ONLY_ENCODINGS: Partial<Record<Encoding, string>> = {
  utf16le: 'UTF-16 LE',
  utf16be: 'UTF-16 BE',
  utf32le: 'UTF-32 LE',
  utf32be: 'UTF-32 BE'
}

export function detectEol(content: string): Eol {
  const crlf = (content.match(/\r\n/g) ?? []).length
  const lf = (content.match(/\n/g) ?? []).length
  const loneLf = lf - crlf

  if (crlf === 0 && loneLf === 0) return '\r\n'
  return crlf > loneLf ? '\r\n' : '\n'
}

function applyEol(content: string, eol: Eol): string {
  return content.replace(/\r\n|\r|\n/g, eol)
}

function detectBom(buffer: Buffer): { encoding: Encoding; bomLength: number } {
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xfe &&
    buffer[2] === 0x00 &&
    buffer[3] === 0x00
  ) {
    return { encoding: 'utf32le', bomLength: 4 }
  }

  if (
    buffer.length >= 4 &&
    buffer[0] === 0x00 &&
    buffer[1] === 0x00 &&
    buffer[2] === 0xfe &&
    buffer[3] === 0xff
  ) {
    return { encoding: 'utf32be', bomLength: 4 }
  }

  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return { encoding: 'utf16le', bomLength: 2 }
  }

  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return { encoding: 'utf16be', bomLength: 2 }
  }

  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { encoding: 'utf8bom', bomLength: 3 }
  }

  return { encoding: 'utf8', bomLength: 0 }
}

export function decodeBuffer(buffer: Buffer): DecodedFile {
  const { encoding, bomLength } = detectBom(buffer)
  const body = buffer.subarray(bomLength)

  if (encoding === 'utf8' || encoding === 'utf8bom') {
    if (encoding === 'utf8' && buffer.subarray(0, 4096).includes(0)) {
      const content = new TextDecoder('utf-8').decode(buffer)
      return {
        content,
        encoding: 'utf8',
        eol: detectEol(content),
        readOnly: true,
        readOnlyReason: '文件包含二进制内容（NUL 字节），已只读打开'
      }
    }

    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(body)
      return {
        content,
        encoding,
        eol: detectEol(content),
        readOnly: false
      }
    } catch {
      if (encoding === 'utf8bom') {
        const content = new TextDecoder('utf-8').decode(body)
        return {
          content,
          encoding,
          eol: detectEol(content),
          readOnly: true,
          readOnlyReason: 'UTF-8 BOM 文件包含无效字节，已只读打开'
        }
      }

      const content = iconv.decode(buffer, 'gb18030')
      return {
        content,
        encoding: 'gb18030',
        eol: detectEol(content),
        readOnly: false
      }
    }
  }

  const label = READ_ONLY_ENCODINGS[encoding] ?? encoding.toUpperCase()
  const content = iconv.decode(body, encoding).replace(/^\uFEFF/, '')
  return {
    content,
    encoding,
    eol: detectEol(content),
    readOnly: true,
    readOnlyReason: `${label} 编码暂不支持编辑，已只读打开`
  }
}

export function encodeText(content: string, encoding: Encoding, eol: Eol): Buffer {
  if (READ_ONLY_ENCODINGS[encoding]) {
    throw new FileOperationError(
      'readonly',
      `${READ_ONLY_ENCODINGS[encoding]} 编码暂不支持保存，请另存为 UTF-8`
    )
  }

  const text = applyEol(content, eol)

  switch (encoding) {
    case 'utf8':
      return Buffer.from(text, 'utf8')
    case 'utf8bom':
      return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')])
    case 'gb18030':
      return iconv.encode(text, 'gb18030')
    default:
      throw new FileOperationError('unsupported', `不支持的编码：${encoding}`)
  }
}

async function statOrNull(path: string): Promise<Stats | null> {
  try {
    return await fs.stat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function assertAbsolute(path: string): void {
  if (!isAbsolute(path)) {
    throw new FileOperationError('invalid', '文件路径必须是绝对路径')
  }
}

export async function readMarkdownFile(path: string): Promise<FileReadResult> {
  assertAbsolute(path)

  try {
    const info = await statOrNull(path)
    if (!info) {
      throw new FileOperationError('notfound', '文件不存在')
    }
    if (!info.isFile()) {
      throw new FileOperationError('invalid', '目标不是文件')
    }

    const buffer = await fs.readFile(path)
    const decoded = decodeBuffer(buffer)

    return {
      ...decoded,
      path,
      name: basename(path),
      mtimeMs: info.mtimeMs
    }
  } catch (error) {
    if (error instanceof FileOperationError) throw error
    throw new FileOperationError('io', `读取文件失败：${(error as Error).message}`)
  }
}

export async function saveMarkdownFile(request: SaveFileRequest): Promise<SaveFileResult> {
  const { path, content, encoding, eol, expectedMtimeMs, allowRecreate } = request
  assertAbsolute(path)

  try {
    const current = await statOrNull(path)

    if (!current && !allowRecreate) {
      throw new FileOperationError('missing', '文件已被删除或移动')
    }

    if (current) {
      if (
        expectedMtimeMs <= 0 ||
        Math.abs(current.mtimeMs - expectedMtimeMs) > 1
      ) {
        throw new FileOperationError(
          'conflict',
          '文件已在磁盘上被修改，保存已阻止',
          current.mtimeMs
        )
      }
    }

    const encoded = encodeText(content, encoding, eol)
    const normalized = applyEol(content, eol)
    const roundTrip = decodeBuffer(encoded)

    if (roundTrip.readOnly || roundTrip.content !== normalized) {
      throw new FileOperationError('roundtrip', '内容无法用当前编码完整保存，已取消写入')
    }

    const tempPath = join(
      dirname(path),
      `.${basename(path)}.${process.pid}.${Date.now()}.${tempSequence++}.tmp`
    )

    try {
      await fs.writeFile(tempPath, encoded)
      await fs.rename(tempPath, path)
    } catch (error) {
      await fs.rm(tempPath, { force: true }).catch(() => undefined)
      throw new FileOperationError('io', `保存文件失败：${(error as Error).message}`)
    }

    const saved = await fs.stat(path)
    return { mtimeMs: saved.mtimeMs }
  } catch (error) {
    if (error instanceof FileOperationError) throw error
    throw new FileOperationError('io', `保存文件失败：${(error as Error).message}`)
  }
}
