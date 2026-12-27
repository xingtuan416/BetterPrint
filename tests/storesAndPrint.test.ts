import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
  BrowserWindow: vi.fn(),
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: { onHeadersReceived: vi.fn() }
    }
  }
}))

import { filesFromArgv } from '../src/main/openQueue'
import { resolveElectronPageSize, validatePrintPayload, validatePrintSheetsOptions } from '../src/main/services/print'
import { DEFAULT_PRINT_SETTINGS, sanitizePersistedSettings } from '../src/renderer/src/stores/uiStore'

describe('settings hydration, openQueue argv & print service validation', () => {
  it('sanitizes corrupt persisted settings without crashes or invalid perSheet/mode values', () => {
    const clean = sanitizePersistedSettings({
      theme: 'invalid',
      printSettings: {
        mode: null,
        perSheet: 0,
        copies: 2.9,
        margin: -50,
        gutter: 999,
        rangeText: null,
        pageNumbers: { enabled: true, start: -5, position: null, size: 999, scope: 'invalid' }
      },
      appPrefs: { autoWizard: 'yes', useOfficeConvert: true },
      recents: [null, { path: '', name: 'x' }, { path: '/a.pdf', name: 'a.pdf' }, { path: '/a.pdf', name: 'dup' }]
    })

    expect(clean.theme).toBe('light')
    expect(clean.printSettings.mode).toBe(DEFAULT_PRINT_SETTINGS.mode)
    expect(clean.printSettings.perSheet).toBe(1)
    expect(clean.printSettings.copies).toBe(2)
    expect(clean.printSettings.margin).toBe(0)
    expect(clean.printSettings.gutter).toBe(20)
    expect(clean.printSettings.rangeText).toBe('')
    expect(clean.printSettings.pageNumbers.start).toBe(0)
    expect(clean.printSettings.pageNumbers.position).toBe('bottom-center')
    expect(clean.printSettings.pageNumbers.size).toBe(22)
    expect(clean.printSettings.pageNumbers.scope).toBe('page')
    expect(clean.appPrefs.autoWizard).toBe(true)
    expect(clean.appPrefs.useOfficeConvert).toBe(true)
    expect(clean.recents).toEqual([{ path: '/a.pdf', name: 'a.pdf' }])
  })

  it('resolves relative argv files against workingDirectory, supports --, and rejects directories', () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'bp-argv-'))
    try {
      const f1 = path.join(tmpDir, 'report.pdf')
      const fDash = path.join(tmpDir, '-invoice.pdf')
      const fakeDir = path.join(tmpDir, 'folder.pdf')
      writeFileSync(f1, 'x')
      writeFileSync(fDash, 'y')
      mkdirSync(fakeDir)

      const picked = filesFromArgv(
        ['BetterPrint.exe', '--flag', 'report.pdf', 'report.pdf', 'folder.pdf', '--', '-invoice.pdf'],
        tmpDir,
        true
      )
      expect(picked).toEqual([path.resolve(f1), path.resolve(fDash)])
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('validates print payloads and resolves Electron page sizes accurately', () => {
    expect(resolveElectronPageSize(210, 297)).toBe('A4')
    expect(resolveElectronPageSize(297, 210)).toBe('A4')
    expect(resolveElectronPageSize(420, 297)).toBe('A3')
    expect(resolveElectronPageSize(215.9, 279.4)).toBe('Letter')
    expect(resolveElectronPageSize(100, 150)).toEqual({ width: 100000, height: 150000 })

    expect(() =>
      validatePrintPayload({ wmm: Number.NaN, hmm: 297, grayscale: false, sheets: [] })
    ).toThrow()

    const opts = validatePrintSheetsOptions({
      payload: { wmm: 210, hmm: 297, grayscale: false, sheets: [{ wmm: 210, hmm: 297, placements: [], stamps: [] }] },
      silent: true,
      copies: 3.7
    })
    expect(opts.copies).toBe(3)
  })
})
