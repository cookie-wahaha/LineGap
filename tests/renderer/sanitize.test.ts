// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { sanitizeHtml } from '@renderer/preview/sanitize'

describe('sanitizeHtml', () => {
  it('移除 script', () => {
    expect(sanitizeHtml('<script>alert(1)</script><p>ok</p>')).not.toContain('<script')
    expect(sanitizeHtml('<p>ok</p>')).toContain('<p>ok</p>')
  })

  it('移除事件属性', () => {
    const html = sanitizeHtml('<img src="x.png" onerror="alert(1)">')
    expect(html).not.toContain('onerror')
    expect(html).toContain('src="x.png"')
  })

  it('移除 javascript: 链接', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:')
  })

  it('移除 iframe 和 form', () => {
    expect(sanitizeHtml('<iframe src="x"></iframe>')).not.toContain('<iframe')
    expect(sanitizeHtml('<form><input></form>')).not.toContain('<form')
  })

  it('保留 details/summary/kbd 等文档标签', () => {
    const html = sanitizeHtml('<details><summary>标题</summary><kbd>Ctrl</kbd></details>')
    expect(html).toContain('<details>')
    expect(html).toContain('<summary>')
    expect(html).toContain('<kbd>')
  })

  it('保留 KaTeX 需要的 style 属性', () => {
    const html = sanitizeHtml('<span class="katex" style="height:1em">x</span>')
    expect(html).toContain('style=')
    expect(html).toContain('height:1em')
  })

  it('保留 https 链接', () => {
    const html = sanitizeHtml('<a href="https://example.com">示例</a>')
    expect(html).toContain('href="https://example.com"')
  })
})
