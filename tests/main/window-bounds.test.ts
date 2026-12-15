import { describe, expect, it } from 'vitest'
import { isVisibleOnSomeDisplay } from '../../src/main/window-bounds'

const primary = { x: 0, y: 0, width: 1920, height: 1040 }
const secondary = { x: 1920, y: 0, width: 1280, height: 1024 }

describe('isVisibleOnSomeDisplay', () => {
  it('完全在主屏内', () => {
    expect(isVisibleOnSomeDisplay({ x: 100, y: 100, width: 1180, height: 820 }, [primary])).toBe(
      true
    )
  })

  it('在第二块屏幕内', () => {
    expect(
      isVisibleOnSomeDisplay({ x: 2000, y: 100, width: 1180, height: 820 }, [primary, secondary])
    ).toBe(true)
  })

  it('完全在屏幕外', () => {
    expect(
      isVisibleOnSomeDisplay({ x: 5000, y: 100, width: 1180, height: 820 }, [primary, secondary])
    ).toBe(false)
  })

  it('只露出一小条也算不可见', () => {
    expect(isVisibleOnSomeDisplay({ x: 1900, y: 100, width: 1180, height: 820 }, [primary])).toBe(
      false
    )
  })

  it('没有保存坐标时不可见', () => {
    expect(isVisibleOnSomeDisplay({ x: null, y: null, width: 1180, height: 820 }, [primary])).toBe(
      false
    )
  })
})
