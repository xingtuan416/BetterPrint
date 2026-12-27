import { app, type BrowserWindow, session, type WebContents } from 'electron'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { JOB_ASSET_SCHEME, PROD_APP_ORIGIN } from './protocol'

/** 已授权读取的本地文件路径集合上限（防止长会话无限增长） */
const MAX_AUTHORIZED_PATHS = 2000

/** 已授权读取的本地文件路径集合（仅允许用户通过对话框、拖拽、打开方式或已校验历史记录授权的文件） */
const authorizedPaths = new Set<string>()

const DEV_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const WIN_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9'
])

function normalizeAuthPath(filePath: string): string {
  const resolved = path.resolve(filePath)
  // Windows 与默认 macOS APFS 均为大小写不敏感文件系统
  return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved
}

function addAuthorizedNormalized(normalized: string): void {
  if (authorizedPaths.has(normalized)) {
    // 刷新插入顺序以近似 LRU
    authorizedPaths.delete(normalized)
  } else if (authorizedPaths.size >= MAX_AUTHORIZED_PATHS) {
    const oldest = authorizedPaths.values().next().value
    if (oldest !== undefined) authorizedPaths.delete(oldest)
  }
  authorizedPaths.add(normalized)
}

function hasNetworkOrDevicePrefix(raw: string): boolean {
  // 拦截 \\、//、\/、/\ 混合斜杠 UNC 路径以及 \??\、\\?\、\\.\ 设备路径
  return /^[\\/]{2}|^\\\?\?\\|^[\\/][?.][\\/]/.test(raw)
}

/** 拒绝 Windows UNC 网络共享路径（含混合斜杠与设备前缀），防止触发 NTLM 凭据泄露 */
export function isNetworkPath(filePath: string): boolean {
  if (typeof filePath !== 'string') return true
  const trimmed = filePath.trim()
  if (!trimmed) return false
  if (hasNetworkOrDevicePrefix(trimmed)) return true
  const resolved = path.resolve(trimmed)
  return hasNetworkOrDevicePrefix(resolved)
}

/** 仅在非打包开发态解析受信任的本地 Vite 开发服务器 URL；生产态恒返回 null */
export function getDevRendererUrl(): string | null {
  if (app?.isPackaged) return null
  const raw = process.env['ELECTRON_RENDERER_URL']?.trim()
  if (!raw) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!DEV_LOCAL_HOSTS.has(parsed.hostname)) return null
    return parsed.href
  } catch {
    return null
  }
}

function stripIllegalFileNameChars(input: string): string {
  let out = ''
  for (const ch of input) {
    const code = ch.charCodeAt(0)
    out += code < 0x20 || '<>:"/\\|?*'.includes(ch) ? '-' : ch
  }
  return out
}

/** 清洗保存对话框默认文件名，防止 Windows UNC 触发、路径穿越与非法字符（如冒号） */
export function sanitizeSaveFileName(suggestedName: unknown): string {
  if (typeof suggestedName !== 'string') return 'BetterPrint.pdf'
  const raw = suggestedName.trim()
  if (!raw) return 'BetterPrint.pdf'
  const slashIdx = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'))
  const base = stripIllegalFileNameChars(slashIdx >= 0 ? raw.slice(slashIdx + 1) : raw)
    .replace(/^\.+/, '')
    .trim()
  if (!base || base === '.' || base === '..') return 'BetterPrint.pdf'

  const withoutPdf = base.replace(/\.pdf$/i, '').trim()
  const stem = (withoutPdf || 'BetterPrint').slice(0, 116).replace(/[. ]+$/, '')
  if (!stem || WIN_RESERVED_NAMES.has(stem.toUpperCase())) return 'BetterPrint.pdf'
  return `${stem}.pdf`
}

/** 登记可信来源的本地文件路径（若文件已落盘则同步规范化并拒绝指向网络路径的符号链接） */
export function authorizeFilePaths(paths: readonly string[]): void {
  for (const p of paths) {
    if (typeof p !== 'string' || !p.trim() || isNetworkPath(p) || !path.isAbsolute(p)) continue
    let real: string | null = null
    try {
      real = realpathSync(p)
    } catch {
      real = null
    }
    if (real && isNetworkPath(real)) continue
    addAuthorizedNormalized(normalizeAuthPath(p))
    if (real) addAuthorizedNormalized(normalizeAuthPath(real))
  }
}

/** 检查文件路径是否已由用户交互渠道授权 */
export function isAuthorizedFilePath(filePath: string): boolean {
  if (!filePath || isNetworkPath(filePath) || !path.isAbsolute(filePath)) return false
  if (authorizedPaths.has(normalizeAuthPath(filePath))) return true
  try {
    const real = realpathSync(filePath)
    if (isNetworkPath(real)) return false
    return authorizedPaths.has(normalizeAuthPath(real))
  } catch {
    return false
  }
}

function getAllowedProdHtmlUrls(): Set<string> {
  const rendererDir = path.join(__dirname, '../renderer')
  return new Set([
    `${PROD_APP_ORIGIN}/index.html`,
    `${PROD_APP_ORIGIN}/print.html`,
    pathToFileURL(path.join(rendererDir, 'index.html')).href,
    pathToFileURL(path.join(rendererDir, 'print.html')).href
  ])
}

export function isAllowedNavigation(url: string): boolean {
  const devUrl = getDevRendererUrl()
  try {
    const parsed = new URL(url)
    if (devUrl) {
      const devParsed = new URL(devUrl)
      return parsed.origin === devParsed.origin
    }
    const cleanHref = `${parsed.protocol}//${parsed.host}${parsed.pathname}`
    return (parsed.protocol === 'app:' || parsed.protocol === 'file:') && getAllowedProdHtmlUrls().has(cleanHref)
  } catch {
    return false
  }
}

/** 注入分级 Content-Security-Policy（生产严格禁用 inline script，仅开发态且非打包时放行本地 Vite HMR） */
export function installCsp(): void {
  const devUrl = getDevRendererUrl()
  const devParsed = devUrl ? new URL(devUrl) : null
  const devOrigin = devParsed?.origin ?? null
  const devHost = devParsed?.host ?? null

  const csp = devOrigin
    ? [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        `img-src 'self' blob: data: ${JOB_ASSET_SCHEME}:`,
        "font-src 'self' data:",
        `connect-src 'self' blob: data: ${JOB_ASSET_SCHEME}: ${devOrigin} ws://${devHost} wss://${devHost}`,
        "object-src 'none'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
        "base-uri 'self'"
      ].join('; ')
    : [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        `img-src 'self' blob: data: ${JOB_ASSET_SCHEME}:`,
        "font-src 'self' data:",
        `connect-src 'self' blob: data: ${JOB_ASSET_SCHEME}:`,
        "object-src 'none'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
        "base-uri 'self'"
      ].join('; ')

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    let isAppUrl =
      details.url.startsWith(`${PROD_APP_ORIGIN}/`) || details.url.startsWith('file://')
    if (!isAppUrl && devOrigin) {
      try {
        isAppUrl = new URL(details.url).origin === devOrigin
      } catch {
        isAppUrl = false
      }
    }
    if (!isAppUrl) {
      callback({ responseHeaders: details.responseHeaders })
      return
    }
    const headers: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(details.responseHeaders ?? {})) {
      if (k.toLowerCase() !== 'content-security-policy') {
        headers[k] = v
      }
    }
    headers['Content-Security-Policy'] = [csp]
    callback({ responseHeaders: headers })
  })
}

/** 安装全局 Session 权限拒绝策略与所有 WebContents 的基线防护 */
export function installSessionSecurity(): void {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)

  app.on('web-contents-created', (_e, contents) => {
    applyWebContentsSecurity(contents, false)
  })
}

function applyWebContentsSecurity(contents: WebContents, blockAllNavigation: boolean): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-attach-webview', (e) => {
    e.preventDefault()
  })
  contents.on('will-navigate', (e, url) => {
    if (blockAllNavigation || !isAllowedNavigation(url)) e.preventDefault()
  })
  contents.on('will-redirect', (e, url) => {
    if (blockAllNavigation || !isAllowedNavigation(url)) e.preventDefault()
  })
  contents.on('will-frame-navigate', (e) => {
    if (blockAllNavigation || !isAllowedNavigation(e.url)) e.preventDefault()
  })
}

/** 统一窗口安全防护：禁止未授权弹窗、子帧/重定向与外部跳转（含误拖文件导致的导航） */
export function applyWindowSecurity(win: BrowserWindow, blockAllNavigation = false): void {
  applyWebContentsSecurity(win.webContents, blockAllNavigation)
}
