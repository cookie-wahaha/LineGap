import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { copySession, isSameSession, sessionFromTabs, touchRecent } from '@renderer/lib/recent'

describe('touchRecent', () => {
  it('把新路径放到最前并去重（不区分大小写/斜杠）', () => {
    const recent = ['C:\\docs\\a.md', 'C:\\docs\\b.md']
    expect(touchRecent(recent, 'c:/docs/A.md')).toEqual(['c:/docs/A.md', 'C:\\docs\\b.md'])
  })

  it('限制条数', () => {
    const recent = Array.from({ length: 12 }, (_, i) => `C:\\docs\\${i}.md`)
    const next = touchRecent(recent, 'C:\\docs\\new.md', 12)
    expect(next).toHaveLength(12)
    expect(next[0]).toBe('C:\\docs\\new.md')
    expect(next[11]).toBe('C:\\docs\\10.md')
  })

  it('空路径不改变列表', () => {
    expect(touchRecent(['a'], '')).toEqual(['a'])
  })
})

describe('session helpers', () => {
  it('构造并比较会话', () => {
    const session = sessionFromTabs(['C:\\a.md'], 'C:\\a.md')
    expect(session).toEqual({ tabs: ['C:\\a.md'], active: 'C:\\a.md' })
    expect(isSameSession(session, { tabs: ['C:\\a.md'], active: 'C:\\a.md' })).toBe(true)
    expect(isSameSession(session, { tabs: [], active: null })).toBe(false)
  })

  it('可以从 Vue 响应式对象复制出普通会话（structuredClone 做不到）', () => {
    const proxied = reactive({ tabs: ['C:\\a.md'], active: 'C:\\a.md' })
    expect(() => structuredClone(proxied)).toThrow()
    expect(copySession(proxied)).toEqual({ tabs: ['C:\\a.md'], active: 'C:\\a.md' })
  })
})
