import { describe, expect, it } from 'vitest'
import {
  extractFilePaths,
  extractLaunchIntent,
  extractShellNewPath
} from '../../src/main/args'

describe('extractFilePaths', () => {
  it('只保留存在的文件并跳过开关', () => {
    const files = new Set(['C:\\a.md', 'C:\\b.md'])
    expect(
      extractFilePaths(
        ['app.exe', 'C:\\a.md', '--user-data-dir=x', 'C:\\dir', 'C:\\b.md'],
        (path) => files.has(path)
      )
    ).toEqual(['C:\\a.md', 'C:\\b.md'])
  })

  it('去重', () => {
    const files = new Set(['C:\\a.md'])
    expect(extractFilePaths(['app.exe', 'C:\\a.md', 'C:\\a.md'], (p) => files.has(p))).toEqual([
      'C:\\a.md'
    ])
  })

  it('空参数返回空数组', () => {
    expect(extractFilePaths([], () => true)).toEqual([])
  })
})

describe('extractLaunchIntent', () => {
  it('解析桌面右键新建 Markdown', () => {
    expect(extractLaunchIntent(['LineGap.exe', '--new', 'markdown'])).toEqual({
      kind: 'markdown',
      dir: null
    })
  })

  it('解析目录右键新建文本并带上目标目录', () => {
    expect(
      extractLaunchIntent(['LineGap.exe', '--new', 'text', '--dir', 'C:\\笔记'])
    ).toEqual({ kind: 'text', dir: 'C:\\笔记' })
  })

  it('支持等号写法', () => {
    expect(extractLaunchIntent(['LineGap.exe', '--new=txt', '--dir=D:\\docs'])).toEqual({
      kind: 'text',
      dir: 'D:\\docs'
    })
  })

  it('普通打开文件不产生新建意图', () => {
    expect(extractLaunchIntent(['LineGap.exe', 'C:\\a.md'])).toBeNull()
  })
})

describe('extractShellNewPath', () => {
  it('解析 ShellNew 传入的新文件路径', () => {
    expect(
      extractShellNewPath(['LineGap.exe', '--shell-new', 'C:\\Users\\a\\Desktop\\新建 行隙文本笔记.txt'])
    ).toBe('C:\\Users\\a\\Desktop\\新建 行隙文本笔记.txt')
  })

  it('支持等号写法并忽略普通参数', () => {
    expect(extractShellNewPath(['LineGap.exe', '--shell-new=C:\\a\\b.md'])).toBe('C:\\a\\b.md')
    expect(extractShellNewPath(['LineGap.exe', 'C:\\a.md'])).toBeNull()
  })
})
