import { describe, expect, it } from 'vitest'
import type { ThemeMeta } from '@shared/types'
import { buildUserSettingsCss, resolveFontFamily } from '@renderer/preview/theme'

const paper: ThemeMeta = {
  id: 'paper',
  name: '书页',
  dark: false,
  fontFamily: 'Georgia, serif',
  source: 'builtin',
  css: ''
}

describe('resolveFontFamily', () => {
  it('跟随主题时使用主题字体', () => {
    expect(resolveFontFamily(paper, 'theme')).toBe('Georgia, serif')
  })

  it('主题没有字体时回退系统字体', () => {
    const theme = { ...paper, fontFamily: undefined }
    expect(resolveFontFamily(theme, 'theme')).toContain('Microsoft YaHei')
  })

  it('显式字体设置覆盖主题', () => {
    expect(resolveFontFamily(paper, 'system')).toContain('Microsoft YaHei')
    expect(resolveFontFamily(paper, 'serif')).toContain('Georgia')
    expect(resolveFontFamily(paper, 'kai')).toContain('KaiTi')
  })
})

describe('buildUserSettingsCss', () => {
  it('用 !important 保证用户字号/宽度/字体生效', () => {
    const css = buildUserSettingsCss()
    expect(css).toContain('--md-font-size')
    expect(css).toContain('--md-content-width')
    expect(css).toContain('--md-font-family')
    expect(css.match(/!important/g)).toHaveLength(3)
  })
})
