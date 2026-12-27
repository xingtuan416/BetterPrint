import { describe, expect, it, vi } from 'vitest'

const state = { isPackaged: false, headersHandler: null as null | ((details: any, cb: any) => void) }

vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return state.isPackaged
    },
    on: vi.fn()
  },
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn()
  },
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: {
        onHeadersReceived: vi.fn((fn) => {
          state.headersHandler = fn
        })
      }
    }
  }
}))

import path from 'node:path'
import {
  authorizeFilePaths,
  getDevRendererUrl,
  installCsp,
  isAllowedNavigation,
  isAuthorizedFilePath,
  isNetworkPath,
  sanitizeSaveFileName
} from '../src/main/security'

describe('main security baseline', () => {
  it('rejects UNC, mixed-slash network paths, and Win32 device prefixes', () => {
    expect(isNetworkPath('\\\\fileserver\\share\\doc.pdf')).toBe(true)
    expect(isNetworkPath('//fileserver/share/doc.pdf')).toBe(true)
    expect(isNetworkPath('\\/fileserver\\share\\doc.pdf')).toBe(true)
    expect(isNetworkPath('/\\fileserver/share/doc.pdf')).toBe(true)
    expect(isNetworkPath('\\\\?\\UNC\\attacker\\share\\a.pdf')).toBe(true)
    expect(isNetworkPath('\\\\.\\pipe\\foo.pdf')).toBe(true)
    expect(isNetworkPath('C:\\Users\\demo\\doc.pdf')).toBe(false)
    expect(isNetworkPath('/Users/demo/doc.pdf')).toBe(false)
  })

  it('authorizes only explicitly registered absolute local paths', () => {
    const samplePath = path.resolve('tests', 'fixtures', 'authorized-sample.pdf')
    const unknownPath = path.resolve('tests', 'fixtures', 'unregistered.pdf')

    expect(isAuthorizedFilePath(samplePath)).toBe(false)
    authorizeFilePaths([samplePath, '\\\\evil\\share\\a.pdf', '\\/evil\\share\\b.pdf', 'relative/path.pdf'])

    expect(isAuthorizedFilePath(samplePath)).toBe(true)
    expect(isAuthorizedFilePath(unknownPath)).toBe(false)
    expect(isAuthorizedFilePath('\\\\evil\\share\\a.pdf')).toBe(false)
    expect(isAuthorizedFilePath('\\/evil\\share\\b.pdf')).toBe(false)
    expect(isAuthorizedFilePath('relative/path.pdf')).toBe(false)
  })

  it('ignores ELECTRON_RENDERER_URL in packaged builds and rejects non-local dev URLs', () => {
    const prev = process.env['ELECTRON_RENDERER_URL']
    try {
      state.isPackaged = false
      process.env['ELECTRON_RENDERER_URL'] = 'http://localhost:5173'
      expect(getDevRendererUrl()).toBe('http://localhost:5173/')

      process.env['ELECTRON_RENDERER_URL'] = 'https://evil.example'
      expect(getDevRendererUrl()).toBeNull()

      process.env['ELECTRON_RENDERER_URL'] = 'not-a-valid-url'
      expect(getDevRendererUrl()).toBeNull()

      state.isPackaged = true
      process.env['ELECTRON_RENDERER_URL'] = 'http://localhost:5173'
      expect(getDevRendererUrl()).toBeNull()
      expect(isAllowedNavigation('https://evil.example')).toBe(false)
      expect(isAllowedNavigation('app://betterprint/index.html')).toBe(true)
    } finally {
      state.isPackaged = false
      if (prev === undefined) delete process.env['ELECTRON_RENDERER_URL']
      else process.env['ELECTRON_RENDERER_URL'] = prev
    }
  })

  it('sanitizes save dialog suggested filenames against colons, traversal, UNC, and reserved names', () => {
    expect(sanitizeSaveFileName('扫描文档 14:35·彩色增强-常规逐页.pdf')).toBe('扫描文档 14-35·彩色增强-常规逐页.pdf')
    expect(sanitizeSaveFileName('\\\\attacker\\share\\out.pdf')).toBe('out.pdf')
    expect(sanitizeSaveFileName('../../etc/passwd')).toBe('passwd.pdf')
    expect(sanitizeSaveFileName('CON.pdf')).toBe('BetterPrint.pdf')
    expect(sanitizeSaveFileName('')).toBe('BetterPrint.pdf')
  })

  it('injects hardened production CSP stripping case-variant existing headers', () => {
    const prev = process.env['ELECTRON_RENDERER_URL']
    try {
      delete process.env['ELECTRON_RENDERER_URL']
      state.isPackaged = true
      installCsp()
      expect(state.headersHandler).not.toBeNull()

      let outHeaders: Record<string, string[]> | undefined
      state.headersHandler!(
        {
          url: 'app://betterprint/index.html',
          responseHeaders: { 'content-security-policy': ["default-src *"], 'X-Test': ['1'] }
        },
        (res: { responseHeaders: Record<string, string[]> }) => {
          outHeaders = res.responseHeaders
        }
      )
      expect(outHeaders?.['content-security-policy']).toBeUndefined()
      const csp = outHeaders?.['Content-Security-Policy']?.[0] ?? ''
      expect(csp).toContain("frame-src 'none'")
      expect(csp).toContain("form-action 'none'")
      expect(csp).toContain("'wasm-unsafe-eval'")
      expect(csp).not.toContain("'unsafe-inline'; worker-src")
    } finally {
      state.isPackaged = false
      if (prev !== undefined) process.env['ELECTRON_RENDERER_URL'] = prev
    }
  })
})
