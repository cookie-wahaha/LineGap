import { describe, expect, it } from 'vitest'
import { countText } from '@renderer/lib/wordcount'

describe('countText', () => {
  it('空文档', () => {
    expect(countText('')).toEqual({ chars: 0, words: 0 })
  })

  it('中文与英文混合', () => {
    expect(countText('你好 world')).toEqual({ chars: 3, words: 1 })
  })

  it('忽略 Markdown 标记', () => {
    expect(countText('# 标题\n\n**正文**')).toEqual({ chars: 4, words: 0 })
  })

  it('忽略代码块和行内代码', () => {
    expect(countText('正文\n\n```js\nconst a = 1\n```\n\n`inline`')).toEqual({
      chars: 2,
      words: 0
    })
  })

  it('链接只统计文字，图片不统计', () => {
    expect(countText('[文字](https://example.com) ![图](a.png)')).toEqual({
      chars: 2,
      words: 0
    })
  })

  it('英文标点和数字', () => {
    expect(countText('Hello, world! 2026')).toEqual({ chars: 3, words: 3 })
  })
})
