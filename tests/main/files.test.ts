import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import iconv from 'iconv-lite'
import {
  decodeBuffer,
  detectEol,
  encodeText,
  FileOperationError,
  readMarkdownFile,
  saveMarkdownFile
} from '../../src/main/files'

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'linegap-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('decodeBuffer', () => {
  it('解码 UTF-8 并检测换行', () => {
    const decoded = decodeBuffer(Buffer.from('中文\r\n第二行', 'utf8'))
    expect(decoded.encoding).toBe('utf8')
    expect(decoded.content).toBe('中文\r\n第二行')
    expect(decoded.eol).toBe('\r\n')
    expect(decoded.readOnly).toBe(false)
  })

  it('识别并去除 UTF-8 BOM', () => {
    const buffer = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('标题', 'utf8')])
    const decoded = decodeBuffer(buffer)
    expect(decoded.encoding).toBe('utf8bom')
    expect(decoded.content).toBe('标题')
  })

  it('回退 GB18030', () => {
    const decoded = decodeBuffer(iconv.encode('中文内容\n', 'gb18030'))
    expect(decoded.encoding).toBe('gb18030')
    expect(decoded.content).toBe('中文内容\n')
  })

  it('UTF-16LE 只读打开', () => {
    const decoded = decodeBuffer(Buffer.from([0xff, 0xfe, 0x2d, 0x4e]))
    expect(decoded.encoding).toBe('utf16le')
    expect(decoded.content).toBe('中')
    expect(decoded.readOnly).toBe(true)
    expect(decoded.readOnlyReason).toBeTruthy()
  })

  it('UTF-32BE 只读打开', () => {
    const decoded = decodeBuffer(Buffer.from([0x00, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x4e, 0x2d]))
    expect(decoded.encoding).toBe('utf32be')
    expect(decoded.content).toBe('中')
    expect(decoded.readOnly).toBe(true)
  })

  it('含 NUL 的无 BOM 文件只读打开', () => {
    const decoded = decodeBuffer(Buffer.from([0x41, 0x00, 0x42, 0x00]))
    expect(decoded.readOnly).toBe(true)
    expect(decoded.readOnlyReason).toContain('二进制')
  })
})

describe('detectEol / encodeText', () => {
  it('按多数换行符判断', () => {
    expect(detectEol('a\nb\nc\r\nd')).toBe('\n')
    expect(detectEol('a\r\nb\r\nc\nd')).toBe('\r\n')
    expect(detectEol('')).toBe('\r\n')
  })

  it('保存 UTF-8 BOM 时保留 BOM', () => {
    const buffer = encodeText('标题\n', 'utf8bom', '\r\n')
    expect(buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true)
    expect(buffer.subarray(3).toString('utf8')).toBe('标题\r\n')
  })

  it('GB18030 往返', () => {
    const buffer = encodeText('中文\r\n', 'gb18030', '\r\n')
    expect(decodeBuffer(buffer).content).toBe('中文\r\n')
  })

  it('拒绝保存只读编码', () => {
    expect(() => encodeText('x', 'utf16le', '\n')).toThrow(FileOperationError)
  })
})

describe('readMarkdownFile / saveMarkdownFile', () => {
  it('读取文件并返回元信息', async () => {
    const dir = await tempDir()
    const file = join(dir, 'a.md')
    await writeFile(file, '# 标题\r\n', 'utf8')
    const result = await readMarkdownFile(file)
    expect(result.name).toBe('a.md')
    expect(result.content).toBe('# 标题\r\n')
    expect(result.encoding).toBe('utf8')
    expect(result.mtimeMs).toBeGreaterThan(0)
  })

  it('直接保存并保留编码与换行', async () => {
    const dir = await tempDir()
    const file = join(dir, 'b.md')
    await writeFile(file, '# 旧', 'utf8')
    const before = await readMarkdownFile(file)

    const result = await saveMarkdownFile({
      path: file,
      content: '# 新\n第二行',
      encoding: before.encoding,
      eol: '\r\n',
      expectedMtimeMs: before.mtimeMs
    })

    expect(result.mtimeMs).toBeGreaterThanOrEqual(before.mtimeMs)
    expect(await readFile(file, 'utf8')).toBe('# 新\r\n第二行')
    expect((await stat(file)).isFile()).toBe(true)
  })

  it('mtime 不一致时拒绝覆盖', async () => {
    const dir = await tempDir()
    const file = join(dir, 'c.md')
    await writeFile(file, 'old', 'utf8')
    const before = await readMarkdownFile(file)

    await writeFile(file, 'external change', 'utf8')
    const future = new Date(Date.now() + 5000)
    await utimes(file, future, future)

    await expect(
      saveMarkdownFile({
        path: file,
        content: 'mine',
        encoding: before.encoding,
        eol: before.eol,
        expectedMtimeMs: before.mtimeMs
      })
    ).rejects.toMatchObject({ code: 'conflict', currentMtimeMs: expect.any(Number) })

    expect(await readFile(file, 'utf8')).toBe('external change')
  })

  it('文件被删除时默认报 missing，允许重建时写入', async () => {
    const dir = await tempDir()
    const file = join(dir, 'd.md')
    await writeFile(file, 'old', 'utf8')
    const before = await readMarkdownFile(file)
    await rm(file)

    await expect(
      saveMarkdownFile({
        path: file,
        content: 'x',
        encoding: before.encoding,
        eol: before.eol,
        expectedMtimeMs: before.mtimeMs
      })
    ).rejects.toMatchObject({ code: 'missing' })

    await expect(
      saveMarkdownFile({
        path: file,
        content: 'x',
        encoding: before.encoding,
        eol: before.eol,
        expectedMtimeMs: 0,
        allowRecreate: true
      })
    ).resolves.toMatchObject({ mtimeMs: expect.any(Number) })

    expect(await readFile(file, 'utf8')).toBe('x')
  })

  it('往返校验失败时拒绝写入', async () => {
    const dir = await tempDir()
    const file = join(dir, 'e.md')
    await writeFile(file, 'old', 'utf8')
    const before = await readMarkdownFile(file)

    await expect(
      saveMarkdownFile({
        path: file,
        content: '坏字符 \uD800',
        encoding: 'utf8',
        eol: before.eol,
        expectedMtimeMs: before.mtimeMs
      })
    ).rejects.toMatchObject({ code: 'roundtrip' })

    expect(await readFile(file, 'utf8')).toBe('old')
  })

  it('读取不存在的文件报 notfound', async () => {
    const dir = await tempDir()
    await expect(readMarkdownFile(join(dir, 'none.md'))).rejects.toMatchObject({
      code: 'notfound'
    })
  })
})
