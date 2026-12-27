import { describe, expect, it } from 'vitest'
import { buildSheets } from '../src/renderer/src/engine/layout'
import { computeSheetStamps, formatPageNum, stampCssStyle, type SheetStamp } from '../src/renderer/src/engine/pagenum'
import { DEFAULT_PRINT_SETTINGS } from '../src/renderer/src/stores/uiStore'
import type { PageItem, PageNumPosition, PrintSettings } from '../src/renderer/src/types'

function mockPages(count: number): PageItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    sourceId: 's1',
    sourcePage: i + 1,
    kind: 'pdf',
    rotation: 0,
    url: `blob:mock/${i + 1}`,
    wpx: 1654,
    hpx: 2339,
    wmm: 210,
    hmm: 297
  }))
}

function makeStamp(position: PageNumPosition): SheetStamp {
  return {
    text: '1',
    position,
    boxX: 0,
    boxY: 0,
    boxW: 210,
    boxH: 297,
    marginMm: 6,
    sizePt: 10
  }
}

describe('page numbering helpers', () => {
  it('formats page numbers across all styles', () => {
    expect(formatPageNum('plain', 3, 12)).toBe('3')
    expect(formatPageNum('fraction', 3, 12)).toBe('3 / 12')
    expect(formatPageNum('dashed', 3, 12)).toBe('- 3 -')
  })

  it('maps all 6 positions via stampCssStyle to expected CSS coordinates', () => {
    expect(stampCssStyle(makeStamp('top-left'), 210, 297)).toMatchObject({ top: '6mm', left: '6mm' })
    expect(stampCssStyle(makeStamp('top-center'), 210, 297)).toMatchObject({
      top: '6mm',
      left: '105mm',
      transform: 'translateX(-50%)'
    })
    expect(stampCssStyle(makeStamp('top-right'), 210, 297)).toMatchObject({ top: '6mm', right: '6mm' })
    expect(stampCssStyle(makeStamp('bottom-left'), 210, 297)).toMatchObject({ bottom: '6mm', left: '6mm' })
    expect(stampCssStyle(makeStamp('bottom-center'), 210, 297)).toMatchObject({
      bottom: '6mm',
      left: '105mm',
      transform: 'translateX(-50%)'
    })
    expect(stampCssStyle(makeStamp('bottom-right'), 210, 297)).toMatchObject({ bottom: '6mm', right: '6mm' })
  })

  it('computes non-overlapping per-page cell stamps and single sheet stamps cleanly', () => {
    const pages = mockPages(4)
    const idxMap = new Map(pages.map((p, i) => [p.id, i + 1]))
    const perPageSettings: PrintSettings = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'booklet',
      margin: 0,
      pageNumbers: { enabled: true, start: 1, style: 'plain', position: 'bottom-center', size: 10, scope: 'page' }
    }
    const sheets = buildSheets(pages, perPageSettings, [])
    const pageStamps = computeSheetStamps(sheets[0], 0, sheets.length, idxMap, pages.length, perPageSettings)
    expect(pageStamps).toHaveLength(2)
    expect(pageStamps.map((s) => s.text)).toEqual(['4', '1'])
    expect(pageStamps[0].boxX).toBeLessThan(pageStamps[1].boxX)
    expect(pageStamps[0].marginMm).toBeGreaterThanOrEqual(2)
    expect(stampCssStyle(pageStamps[0], sheets[0].wmm, sheets[0].hmm).left).not.toBe(
      stampCssStyle(pageStamps[1], sheets[0].wmm, sheets[0].hmm).left
    )

    const perSheetSettings: PrintSettings = {
      ...perPageSettings,
      pageNumbers: { ...perPageSettings.pageNumbers, scope: 'sheet', style: 'fraction' }
    }
    const sheetStamps = computeSheetStamps(sheets[0], 0, sheets.length, idxMap, pages.length, perSheetSettings)
    expect(sheetStamps).toHaveLength(1)
    expect(sheetStamps[0].text).toBe('1 / 2')
    expect(sheetStamps[0].marginMm).toBeGreaterThanOrEqual(3)
  })

  it('keeps per-page stamps inside the page cell on odd partial last sheets (2-up, 4-up, book)', () => {
    const pages = mockPages(3)
    const idxMap = new Map(pages.map((p, i) => [p.id, i + 1]))
    const bookSettings: PrintSettings = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'book',
      bookDirection: 'vertical',
      pageNumbers: { enabled: true, start: 1, style: 'plain', position: 'bottom-center', size: 10, scope: 'page' }
    }
    const sheets = buildSheets(pages, bookSettings, [])
    const lastSheet = sheets[1]
    expect(lastSheet.placements).toHaveLength(1)
    const [stamp] = computeSheetStamps(lastSheet, 1, sheets.length, idxMap, pages.length, bookSettings)
    expect(stamp.boxH).toBeCloseTo(lastSheet.placements[0].cellH, 4)
    expect(stamp.boxH).toBeLessThan(lastSheet.hmm * 0.6)
  })

  it('skips page 0 when start=0 (cover unnumbered) and offsets fraction denominator cleanly', () => {
    const pages = mockPages(5)
    const idxMap = new Map(pages.map((p, i) => [p.id, i + 1]))
    const coverSettings: PrintSettings = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'standard',
      perSheet: 1,
      pageNumbers: { enabled: true, start: 0, style: 'fraction', position: 'bottom-center', size: 10, scope: 'page' }
    }
    const sheets = buildSheets(pages, coverSettings, [])
    expect(computeSheetStamps(sheets[0], 0, sheets.length, idxMap, pages.length, coverSettings)).toEqual([])
    expect(computeSheetStamps(sheets[1], 1, sheets.length, idxMap, pages.length, coverSettings)[0].text).toBe('1 / 4')
    expect(computeSheetStamps(sheets[4], 4, sheets.length, idxMap, pages.length, coverSettings)[0].text).toBe('4 / 4')

    const chapterSettings: PrintSettings = {
      ...coverSettings,
      pageNumbers: { ...coverSettings.pageNumbers, start: 10 }
    }
    expect(computeSheetStamps(sheets[0], 0, sheets.length, idxMap, pages.length, chapterSettings)[0].text).toBe(
      '10 / 14'
    )
  })
})
