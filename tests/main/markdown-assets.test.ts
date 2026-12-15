import { describe, expect, it } from 'vitest'
import { isAllowedAssetPath } from '../../src/main/markdown-assets'

describe('isAllowedAssetPath', () => {
  it('只允许图片扩展名', () => {
    expect(isAllowedAssetPath('C:\\docs\\a.png')).toBe(true)
    expect(isAllowedAssetPath('C:\\docs\\a.SVG')).toBe(true)
    expect(isAllowedAssetPath('C:\\docs\\a.jpg')).toBe(true)
    expect(isAllowedAssetPath('C:\\docs\\a.webp')).toBe(true)
  })

  it('拒绝文档、程序和目录', () => {
    expect(isAllowedAssetPath('C:\\docs\\a.md')).toBe(false)
    expect(isAllowedAssetPath('C:\\docs\\a.exe')).toBe(false)
    expect(isAllowedAssetPath('C:\\docs\\images')).toBe(false)
    expect(isAllowedAssetPath('C:\\docs\\a')).toBe(false)
  })
})
