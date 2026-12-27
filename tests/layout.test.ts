import { describe, expect, it } from 'vitest'
import {
  buildSheets,
  describeRangeIssue,
  effectivePaperOrientation,
  paperSizeMm,
  resolveRangePages
} from '../src/renderer/src/engine/layout'
import { DEFAULT_PRINT_SETTINGS } from '../src/renderer/src/stores/uiStore'
import type { PageItem, PrintSettings } from '../src/renderer/src/types'

function makePages(count: number, wmm = 210, hmm = 297): PageItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    sourceId: 'src1',
    sourcePage: i + 1,
    kind: 'pdf',
    rotation: 0,
    url: `blob:mock/${i + 1}`,
    wpx: 1654,
    hpx: 2339,
    wmm,
    hmm
  }))
}

function settings(overrides: Partial<PrintSettings> = {}): PrintSettings {
  return { ...DEFAULT_PRINT_SETTINGS, ...overrides }
}

describe('layout engine', () => {
  it('computes paper dimensions accurately for portrait and landscape', () => {
    expect(paperSizeMm('A4', 'portrait')).toEqual({ w: 210, h: 297 })
    expect(paperSizeMm('A4', 'landscape')).toEqual({ w: 297, h: 210 })
    expect(paperSizeMm('A3', 'landscape')).toEqual({ w: 420, h: 297 })
    expect(paperSizeMm('Letter', 'portrait')).toEqual({ w: 215.9, h: 279.4 })
  })

  it('imposes an 8-page booklet in canonical saddle-stitch order', () => {
    const pages = makePages(8)
    const sheets = buildSheets(pages, settings({ mode: 'booklet', paper: 'A4' }), [])

    expect(sheets).toHaveLength(4)
    expect(sheets[0].wmm).toBe(297)
    expect(sheets[0].hmm).toBe(210)
    const pairs = sheets.map((s) => s.placements.map((pl) => pl.page?.sourcePage ?? null))
    expect(pairs).toEqual([
      [8, 1],
      [2, 7],
      [6, 3],
      [4, 5]
    ])
  })

  it('pads booklet pages to a multiple of 4 with null blank placements', () => {
    const pages = makePages(5)
    const sheets = buildSheets(pages, settings({ mode: 'booklet' }), [])

    expect(sheets).toHaveLength(4)
    const pairs = sheets.map((s) => s.placements.map((pl) => pl.page?.sourcePage ?? null))
    expect(pairs).toEqual([
      [null, 1],
      [2, null],
      [null, 3],
      [4, 5]
    ])
  })

  it('handles standard 1-up, 2-up (portrait vertical & landscape side-by-side), and 4-up grouping', () => {
    const pages = makePages(5)
    expect(buildSheets(pages, settings({ mode: 'standard', perSheet: 1 }), [])).toHaveLength(5)
    const s2 = buildSheets(pages, settings({ mode: 'standard', perSheet: 2, orientation: 'portrait' }), [])
    expect(s2).toHaveLength(3)
    expect(s2[0].placements[0].y).toBeLessThan(s2[0].placements[1].y)

    const s2Land = buildSheets(pages, settings({ mode: 'standard', perSheet: 2, orientation: 'landscape' }), [])
    expect(s2Land).toHaveLength(3)
    expect(s2Land[0].placements[0].x).toBeLessThan(s2Land[0].placements[1].x)
    expect(s2Land[0].placements[0].cellY).toBe(s2Land[0].placements[1].cellY)

    const s4 = buildSheets(pages, settings({ mode: 'standard', perSheet: 4 }), [])
    expect(s4).toHaveLength(2)
    expect(s4[0].placements).toHaveLength(4)
    expect(s4[1].placements).toHaveLength(1)
  })

  it('applies book binding gutter on front left and mirrors it to back right for duplex', () => {
    const pages = makePages(4)
    const noGutter = buildSheets(pages, settings({ mode: 'book', bookDirection: 'vertical', gutter: 0 }), [])
    const withGutter = buildSheets(pages, settings({ mode: 'book', bookDirection: 'vertical', gutter: 16 }), [])
    // 正面（sheet 0）：装订线在左，x 向右推移
    expect(withGutter[0].placements[0].cellX).toBeGreaterThan(noGutter[0].placements[0].cellX)
    // 背面（sheet 1）：装订线镜像到右，cellX 回到左边距，右侧留出 gutter
    expect(withGutter[1].placements[0].cellX).toBe(noGutter[1].placements[0].cellX)
    expect(withGutter[1].wmm - (withGutter[1].placements[0].cellX + withGutter[1].placements[0].cellW)).toBeCloseTo(
      withGutter[0].placements[0].cellX,
      5
    )

    const horiz = buildSheets(pages, settings({ mode: 'book', bookDirection: 'horizontal', gutter: 10 }), [])
    expect(horiz[0].wmm).toBe(297)
    expect(horiz[0].hmm).toBe(210)
    expect(horiz[0].placements[0].x).toBeLessThan(horiz[0].placements[1].x)
  })

  it('keeps exam compact mode portrait vertical even when bookDirection is horizontal', () => {
    const pages = makePages(4)
    const s = settings({ mode: 'exam', examStyle: 'compact', bookDirection: 'horizontal', paper: 'A4' })
    expect(effectivePaperOrientation(s)).toEqual({ paper: 'A4', orientation: 'portrait' })

    const sheets = buildSheets(pages, s, [])
    expect(sheets).toHaveLength(2)
    expect(sheets[0].wmm).toBe(210)
    expect(sheets[0].hmm).toBe(297)
    expect(sheets[0].placements[0].y).toBeLessThan(sheets[0].placements[1].y)
  })

  it('forces A3 landscape saddle-stitch for exam fold mode', () => {
    const pages = makePages(4)
    const s = settings({ mode: 'exam', examStyle: 'fold', paper: 'A4' })
    expect(effectivePaperOrientation(s)).toEqual({ paper: 'A3', orientation: 'landscape' })

    const sheets = buildSheets(pages, s, [])
    expect(sheets).toHaveLength(2)
    expect(sheets[0].wmm).toBe(420)
    expect(sheets[0].hmm).toBe(297)
    expect(sheets[0].placements.map((p) => p.page?.sourcePage)).toEqual([4, 1])
    expect(sheets[1].placements.map((p) => p.page?.sourcePage)).toEqual([2, 3])
  })

  it('swaps visual bounding dimensions on 90/270 degree rotations and supports zoom modes', () => {
    const [p] = makePages(1, 210, 297)
    p.rotation = 90
    const [sheetFit] = buildSheets([p], settings({ margin: 10, zoomMode: 'fit' }), [])
    const pl = sheetFit.placements[0]
    expect(pl.w).toBeGreaterThan(pl.h)
    expect(pl.renderH).toBeGreaterThan(pl.renderW)

    p.rotation = 270
    const [sheet270] = buildSheets([p], settings({ margin: 10, zoomMode: 'custom', zoomPercent: 50 }), [])
    expect(sheet270.placements[0].w).toBeCloseTo(pl.w * 0.5, 4)

    const [sheetActual] = buildSheets([p], settings({ margin: 10, zoomMode: 'actual' }), [])
    expect(sheetActual.placements[0].renderW).toBeCloseTo(210, 5)
    expect(sheetActual.placements[0].renderH).toBeCloseTo(297, 5)
  })

  it('guards against corrupt perSheet/mode and zero-dimension pages without looping or NaN', () => {
    const pages = makePages(2, 0, 0)
    const corrupt = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'unknown-mode' as PrintSettings['mode'],
      perSheet: 0 as PrintSettings['perSheet']
    }
    const sheets = buildSheets(pages, corrupt, [])
    expect(sheets).toHaveLength(2)
    expect(Number.isFinite(sheets[0].placements[0].w)).toBe(true)
    expect(Number.isFinite(sheets[0].placements[0].h)).toBe(true)
  })

  it('parses custom ranges with English/Chinese commas, open bounds, and ignores lone dash', () => {
    const pages = makePages(10)
    const custom = resolveRangePages(pages, settings({ rangeMode: 'custom', rangeText: '1-3，5, 8-' }), [])
    expect(custom.map((p) => p.sourcePage)).toEqual([1, 2, 3, 5, 8, 9, 10])

    expect(resolveRangePages(pages, settings({ rangeMode: 'custom', rangeText: '-' }), [])).toEqual([])
    expect(describeRangeIssue('1-3, 5, 8-', 10)).toBeNull()
    expect(describeRangeIssue('abc', 10)).toContain('无法识别')
    expect(describeRangeIssue('5-2', 10)).toContain('起始页大于结束页')
    expect(describeRangeIssue('-', 10)).toContain('缺少起始或结束页码')
    expect(describeRangeIssue('99', 10)).toContain('未匹配到有效页码')

    const selected = resolveRangePages(pages, settings({ rangeMode: 'selected' }), ['p2', 'p7'])
    expect(selected.map((p) => p.sourcePage)).toEqual([2, 7])
  })
})
