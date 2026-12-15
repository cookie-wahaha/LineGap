import { describe, expect, it } from 'vitest'
import {
  classifyHref,
  dirName,
  fileName,
  fromAssetUrl,
  isAllowedExternalUrl,
  isMarkdownPath,
  resolveLocalTarget,
  toAssetUrl
} from '@shared/paths'

describe('isMarkdownPath / file helpers', () => {
  it('识别 markdown 扩展名', () => {
    expect(isMarkdownPath('C:\\docs\\a.md')).toBe(true)
    expect(isMarkdownPath('C:/docs/a.MARKDOWN')).toBe(true)
    expect(isMarkdownPath('C:\\docs\\a.txt')).toBe(false)
  })

  it('取得文件名与目录', () => {
    expect(fileName('C:\\docs\\a.md')).toBe('a.md')
    expect(dirName('C:\\docs\\a.md')).toBe('C:\\docs')
    expect(fileName('C:/docs/a.md')).toBe('a.md')
  })
})

describe('resolveLocalTarget', () => {
  const doc = 'C:\\docs\\notes\\readme.md'

  it('解析相对路径、中文和空格', () => {
    expect(resolveLocalTarget(doc, './img/图 片.png')).toEqual({
      absolutePath: 'C:\\docs\\notes\\img\\图 片.png',
      hash: ''
    })
  })

  it('解析 .. 与 URL 编码', () => {
    expect(resolveLocalTarget(doc, '../assets/a%20b.svg')?.absolutePath).toBe(
      'C:\\docs\\assets\\a b.svg'
    )
  })

  it('解析绝对路径', () => {
    expect(resolveLocalTarget(doc, 'D:/images/x.png')?.absolutePath).toBe('D:\\images\\x.png')
  })

  it('解析带锚点的 markdown 文件', () => {
    const target = resolveLocalTarget(doc, 'other.md#标题')
    expect(target?.absolutePath).toBe('C:\\docs\\notes\\other.md')
    expect(target?.hash).toBe('标题')
  })

  it('拒绝外部地址与危险协议', () => {
    expect(resolveLocalTarget(doc, 'https://example.com/a.png')).toBeNull()
    expect(resolveLocalTarget(doc, 'javascript:alert(1)')).toBeNull()
    expect(resolveLocalTarget(doc, 'data:image/png;base64,abc')).toBeNull()
    expect(resolveLocalTarget(doc, '#本地锚点')).toBeNull()
  })
})

describe('classifyHref', () => {
  const doc = 'C:\\docs\\readme.md'

  it('区分外部链接与锚点', () => {
    expect(classifyHref(doc, 'https://example.com')).toEqual({
      kind: 'external',
      url: 'https://example.com'
    })
    expect(classifyHref(doc, '//example.com/a')).toEqual({
      kind: 'external',
      url: 'https://example.com/a'
    })
    expect(classifyHref(doc, '#章节')).toEqual({ kind: 'anchor', hash: '章节' })
    expect(classifyHref(doc, 'mailto:a@b.com').kind).toBe('external')
  })

  it('区分 markdown 与普通本地文件', () => {
    expect(classifyHref(doc, 'notes/a.md#x')).toMatchObject({
      kind: 'markdown',
      absolutePath: 'C:\\docs\\notes\\a.md',
      hash: 'x'
    })
    expect(classifyHref(doc, 'files/a.pdf')).toMatchObject({
      kind: 'local',
      absolutePath: 'C:\\docs\\files\\a.pdf'
    })
  })

  it('拒绝 javascript / data / file 协议', () => {
    expect(classifyHref(doc, 'javascript:alert(1)').kind).toBe('invalid')
    expect(classifyHref(doc, 'data:text/html,x').kind).toBe('invalid')
    expect(classifyHref(doc, 'file:///C:/secret.md').kind).toBe('invalid')
    expect(classifyHref(doc, '').kind).toBe('invalid')
  })
})

describe('asset url', () => {
  it('往返保留中文与空格', () => {
    const path = 'C:\\docs\\图片\\a b.png'
    const url = toAssetUrl(path)
    expect(url).toBe('mdasset://local/?p=C%3A%5Cdocs%5C%E5%9B%BE%E7%89%87%5Ca%20b.png')
    expect(fromAssetUrl(url)).toBe(path)
  })

  it('拒绝不合法 url', () => {
    expect(fromAssetUrl('https://example.com/a.png')).toBeNull()
    expect(fromAssetUrl('not a url')).toBeNull()
  })
})

describe('isAllowedExternalUrl', () => {
  it('只允许 http/https/mailto', () => {
    expect(isAllowedExternalUrl('https://example.com')).toBe(true)
    expect(isAllowedExternalUrl('http://example.com')).toBe(true)
    expect(isAllowedExternalUrl('mailto:a@b.com')).toBe(true)
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedExternalUrl('file:///C:/x')).toBe(false)
  })
})
