import { describe, expect, it } from 'vitest'
import { APP_ID, APP_NAME } from '@shared/constants'

describe('app constants', () => {
  it('暴露稳定的应用标识', () => {
    expect(APP_ID).toBe('com.liupo.linegap')
    expect(APP_NAME).toBe('行隙')
  })
})
