// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { toAssetUrl } from '@shared/paths'
import { rewritePreviewAssets } from '@renderer/preview/assets'

describe('rewritePreviewAssets', () => {
  const doc = 'C:\\docs\\notes\\readme.md'

  it('把相对图片改写为 mdasset URL', () => {
    const out = rewritePreviewAssets('<p><img src="./img/a.png" alt="x"></p>', doc)
    expect(out).toContain(`src="${toAssetUrl('C:\\docs\\notes\\img\\a.png')}"`)
    expect(out).toContain('alt="x"')
    expect(out).toContain('loading="lazy"')
  })

  it('保留远程和 data 图片', () => {
    const remote = '<img src="https://example.com/a.png">'
    expect(rewritePreviewAssets(remote, doc)).toContain('https://example.com/a.png')

    const data = '<img src="data:image/png;base64,abc">'
    expect(rewritePreviewAssets(data, doc)).toContain('data:image/png;base64,abc')
  })

  it('移除危险或无法解析的图片地址', () => {
    const out = rewritePreviewAssets('<img src="javascript:alert(1)"><img src="file:///C:/x.png">', doc)
    expect(out).not.toContain('javascript:')
    expect(out).not.toContain('file:')
    expect(out.match(/<img/g)?.length).toBe(2)
  })

  it('给表格加横向滚动容器', () => {
    const out = rewritePreviewAssets('<table><tbody><tr><td>x</td></tr></tbody></table>', doc)
    expect(out).toContain('<div class="table-wrap"><table>')
  })
})
