import { afterEach, describe, expect, it, vi } from 'vitest'
import { rememberSmartTag, takeSmartTag } from './smartTagLogin'

afterEach(() => vi.unstubAllGlobals())

describe('SmartTag 登入回跳', () => {
  it('只接受同站標籤路徑，而且只回跳一次', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      setItem: (name: string, value: string) => values.set(name, value),
      getItem: (name: string) => values.get(name) ?? null,
      removeItem: (name: string) => values.delete(name),
    })
    const tag = '/t/' + 'Aa_0'.repeat(8)
    for (const path of [`https://evil.test${tag}`, `//evil.test${tag}`, `${tag}/..`, `${tag}?redirect=/admin`, '/t/%2e%2e']) {
      expect(rememberSmartTag(path)).toBe(false)
    }
    expect(rememberSmartTag(tag)).toBe(true)
    expect(takeSmartTag()).toBe(tag)
    expect(takeSmartTag()).toBeUndefined()
  })

  it('瀏覽器封鎖儲存空間時，沿用原登入流程', () => {
    vi.stubGlobal('sessionStorage', undefined)
    expect(rememberSmartTag('/t/' + 'x'.repeat(32))).toBe(false)
    expect(takeSmartTag()).toBeUndefined()
  })
})
