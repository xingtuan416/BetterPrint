import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => '/tmp',
    getVersion: () => '1.0.0'
  }
}))

import { getEngineChain, isConvertible } from '../src/main/services/convert'
import { compareSemver } from '../src/main/services/updater'
import { getFileExt } from '../src/shared/formats'

describe('main services: converter, formats & updater', () => {
  it('parses file extensions consistently with path.extname semantics', () => {
    expect(getFileExt('report.PDF')).toBe('pdf')
    expect(getFileExt('C:\\docs\\a.b.docx')).toBe('docx')
    expect(getFileExt('doc')).toBe('')
    expect(getFileExt('.pdf')).toBe('')
    expect(getFileExt('README')).toBe('')
    expect(getFileExt('trailing.')).toBe('')
  })

  it('recognizes supported office extensions and rejects extensionless filenames', () => {
    expect(isConvertible('report.doc')).toBe(true)
    expect(isConvertible('report.DOCX')).toBe(true)
    expect(isConvertible('sheet.xls')).toBe(true)
    expect(isConvertible('sheet.xlsx')).toBe(true)
    expect(isConvertible('deck.ppt')).toBe(true)
    expect(isConvertible('deck.pptx')).toBe(true)
    expect(isConvertible('photo.png')).toBe(false)
    expect(isConvertible('book.pdf')).toBe(false)
    expect(isConvertible('doc')).toBe(false)
    expect(isConvertible('.docx')).toBe(false)
  })

  it('prioritizes MS Office -> WPS -> LibreOffice on Windows and LibreOffice only on macOS/Linux', () => {
    expect(getEngineChain('a.doc', 'win32')).toEqual(['word', 'wpsWriter', 'libreOffice'])
    expect(getEngineChain('a.xlsx', 'win32')).toEqual(['excel', 'wpsSpreadsheet', 'libreOffice'])
    expect(getEngineChain('a.pptx', 'win32')).toEqual(['powerPoint', 'wpsPresentation', 'libreOffice'])
    expect(getEngineChain('a.doc', 'darwin')).toEqual(['libreOffice'])
    expect(getEngineChain('a.xlsx', 'linux')).toEqual(['libreOffice'])
    expect(getEngineChain('a.pdf', 'win32')).toEqual([])
  })

  it('compares SemVer 2.0.0 strings accurately including numeric prerelease tags', () => {
    expect(compareSemver('1.1.0', '1.0.0')).toBeGreaterThan(0)
    expect(compareSemver('2.0.0', '1.9.9')).toBeGreaterThan(0)
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0)
    expect(compareSemver('1.0.0', '1.0.1')).toBeLessThan(0)
    expect(compareSemver('1.0.0', '1.0.0-rc.1')).toBeGreaterThan(0)
    expect(compareSemver('1.1.0-beta.1', '1.0.0')).toBeGreaterThan(0)
    expect(compareSemver('1.0.0-rc.10', '1.0.0-rc.2')).toBeGreaterThan(0)
    expect(compareSemver('1.0.0-beta.2', '1.0.0-alpha.10')).toBeGreaterThan(0)
    expect(compareSemver('1.0.0-1', '1.0.0-alpha')).toBeLessThan(0)
  })
})
