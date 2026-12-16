import { describe, expect, it } from 'vitest'
import {
  contrastColor,
  hexToRgb,
  isLightColor,
  normalizeHexColor
} from '../../src/renderer/src/lib/colors'

describe('colors', () => {
  it('校验十六进制颜色', () => {
    expect(normalizeHexColor('#AABBCC')).toBe('#aabbcc')
    expect(normalizeHexColor('red', '#123456')).toBe('#123456')
    expect(normalizeHexColor(null, '#123456')).toBe('#123456')
  })

  it('解析 RGB', () => {
    expect(hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 })
  })

  it('根据亮度选择对比文字颜色', () => {
    expect(isLightColor('#fff6c8')).toBe(true)
    expect(isLightColor('#222222')).toBe(false)
    expect(contrastColor('#fff6c8')).toBe('#2f2408')
    expect(contrastColor('#222222')).toBe('#ffffff')
  })
})
