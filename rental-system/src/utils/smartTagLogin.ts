const LOGIN_RETURN = 'rental.smartTagReturn'
const TAG_PATH = /^\/t\/[A-Za-z0-9_-]{32}$/

export function rememberSmartTag(path: string): boolean {
  if (!TAG_PATH.test(path)) return false
  try {
    globalThis.sessionStorage.setItem(LOGIN_RETURN, path)
    return true
  } catch {
    return false
  }
}

export function takeSmartTag(): string | undefined {
  try {
    const path = globalThis.sessionStorage.getItem(LOGIN_RETURN)
    globalThis.sessionStorage.removeItem(LOGIN_RETURN)
    if (path && TAG_PATH.test(path)) return path
  } catch {
    // 瀏覽器封鎖 sessionStorage 時，沿用原登入回跳。
  }
}
