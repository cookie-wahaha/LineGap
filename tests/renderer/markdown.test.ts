// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '@renderer/preview/markdown'

describe('renderMarkdown', () => {
  it('渲染标题并生成 id', () => {
    const html = renderMarkdown('# 中文标题')
    expect(html).toContain('<h1')
    expect(html).toContain('id="中文标题"')
    expect(html).toContain('中文标题')
  })

  it('为重复标题生成不同的 id', () => {
    const html = renderMarkdown('# 重复\n\n# 重复')
    const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1])
    expect(ids.length).toBe(2)
    expect(new Set(ids).size).toBe(2)
  })

  it('渲染 GFM 表格', () => {
    const html = renderMarkdown('| A | B |\n| - | - |\n| 1 | 2 |')
    expect(html).toContain('<table>')
    expect(html).toContain('<thead>')
    expect(html).toContain('<td>1</td>')
  })

  it('渲染任务列表', () => {
    const html = renderMarkdown('- [x] 已完成\n- [ ] 未完成')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('checked')
  })

  it('渲染删除线与粗体', () => {
    const html = renderMarkdown('**粗体** ~~删除~~')
    expect(html).toContain('<strong>粗体</strong>')
    expect(html).toContain('<s>删除</s>')
  })

  it('渲染带高亮的代码块', () => {
    const html = renderMarkdown('```js\nconst a = 1\n```')
    expect(html).toContain('hljs')
    expect(html).toContain('language-js')
    expect(html).toContain('hljs-keyword')
  })

  it('渲染脚注', () => {
    const html = renderMarkdown('正文[^1]\n\n[^1]: 脚注内容')
    expect(html).toContain('footnote-ref')
    expect(html).toContain('脚注内容')
  })

  it('渲染 KaTeX 公式', () => {
    const html = renderMarkdown('$x^2$')
    expect(html).toContain('class="katex"')
    expect(html).toContain('katex-mathml')
  })

  it('把 mermaid 围栏变成占位块', () => {
    const html = renderMarkdown('```mermaid\ngraph TD; A-->B\n```')
    expect(html).toContain('mermaid-block')
    expect(html).toContain('mermaid-src')
    expect(html).toContain('graph TD; A--&gt;B')
    expect(html).not.toContain('hljs-keyword')
  })

  it('清理危险的原始 HTML', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
  })

  it('200KB 文档在 3 秒内完成渲染', () => {
    const big = Array.from(
      { length: 2000 },
      (_, i) => `## 段落 ${i}\n\n正文 ${'阅读'.repeat(40)}\n`
    ).join('\n')
    const started = performance.now()
    const html = renderMarkdown(big)
    const elapsed = performance.now() - started
    expect(html).toContain('段落 1999')
    expect(elapsed).toBeLessThan(3000)
  })
})
