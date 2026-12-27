import { describe, expect, it } from 'vitest'
import {
  getDuplexFlipHint,
  getPhysicalSheetCount,
  pickBatchSheets
} from '../src/renderer/src/features/print/printRules'
import { DEFAULT_PRINT_SETTINGS } from '../src/renderer/src/stores/uiStore'
import type { Sheet } from '../src/renderer/src/types'

function mockSheets(count: number): Sheet[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    wmm: 210,
    hmm: 297,
    placements: []
  }))
}

describe('print rules helpers', () => {
  it('returns accurate duplex flip-edge hints for landscape vs portrait modes', () => {
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'booklet' })).toContain('沿短边翻转')
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'exam', examStyle: 'fold' })).toContain('沿短边翻转')
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'book', bookDirection: 'horizontal' })).toContain(
      '沿短边翻转'
    )
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'book', bookDirection: 'vertical' })).toContain(
      '沿长边翻转'
    )
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'exam', examStyle: 'compact' })).toContain('沿长边翻转')
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'standard', orientation: 'portrait' })).toContain(
      '沿长边翻转'
    )
    expect(getDuplexFlipHint({ ...DEFAULT_PRINT_SETTINGS, mode: 'standard', orientation: 'landscape' })).toContain(
      '沿短边翻转'
    )
  })

  it('splits front/back batches and reverses back order for face-down output', () => {
    const sheets = mockSheets(5) // 3 fronts [0,2,4], 2 backs [1,3]
    expect(getPhysicalSheetCount(5)).toBe(3)
    expect(pickBatchSheets(sheets, 'front').map((s) => s.index)).toEqual([0, 2, 4])
    expect(pickBatchSheets(sheets, 'back', false).map((s) => s.index)).toEqual([1, 3])
    expect(pickBatchSheets(sheets, 'back', true).map((s) => s.index)).toEqual([3, 1])
    expect(pickBatchSheets(sheets, 'single', false, 2).map((s) => s.index)).toEqual([2])
  })

  it('pads blank backs and expands collated multi-copy manual duplex batches cleanly', () => {
    const sheets = mockSheets(3) // 奇数 3 面：F=[0,2], B=[1, 3(空白补齐)]
    const fronts = pickBatchSheets(sheets, 'front', false, undefined, 2)
    const backsForward = pickBatchSheets(sheets, 'back', false, undefined, 2)
    const backsReverse = pickBatchSheets(sheets, 'back', true, undefined, 2)

    expect(fronts.map((s) => s.index)).toEqual([0, 2, 0, 2])
    expect(backsForward.map((s) => s.index)).toEqual([1, 3, 1, 3])
    expect(backsReverse.map((s) => s.index)).toEqual([3, 1, 3, 1])
    expect(backsForward[1].placements).toEqual([])
    expect(backsReverse[0].placements).toEqual([])
  })
})
