import { describe, expect, it } from 'vitest'
import { computeReorderedPages, resolveDragIds } from '../src/renderer/src/features/pages/reorderPages'

const makeItems = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}` }))
const idsOf = (list: { id: string }[] | null) => list?.map((x) => x.id) ?? null

describe('multi-select drag reorder', () => {
  it('resolves all selected pages in document order when dragging a selected page', () => {
    const pages = makeItems(5)
    // Ctrl-selected in reverse order: p4, p1, p2
    expect(resolveDragIds(pages, ['p4', 'p1', 'p2'], 'p2')).toEqual(['p1', 'p2', 'p4'])
  })

  it('drags only the anchor page when it is not part of the multi-selection', () => {
    const pages = makeItems(5)
    expect(resolveDragIds(pages, ['p1', 'p2'], 'p4')).toEqual(['p4'])
    expect(resolveDragIds(pages, [], 'p3')).toEqual(['p3'])
  })

  it('moves a contiguous multi-selection forward and backward accurately', () => {
    const pages = makeItems(5)
    expect(idsOf(computeReorderedPages(pages, ['p1', 'p2'], 'p4', 'after'))).toEqual(['p3', 'p4', 'p1', 'p2', 'p5'])
    expect(idsOf(computeReorderedPages(pages, ['p1', 'p2'], 'p5', 'after'))).toEqual(['p3', 'p4', 'p5', 'p1', 'p2'])
    expect(idsOf(computeReorderedPages(pages, ['p4', 'p5'], 'p1', 'before'))).toEqual(['p4', 'p5', 'p1', 'p2', 'p3'])
    expect(idsOf(computeReorderedPages(pages, ['p4', 'p5'], 'p2', 'before'))).toEqual(['p1', 'p4', 'p5', 'p2', 'p3'])
  })

  it('gathers non-contiguous selected pages together in document order at target position', () => {
    const pages = makeItems(6)
    // Non-contiguous selection p2 & p5 dropped before p4 (which sits between them)
    expect(idsOf(computeReorderedPages(pages, ['p5', 'p2'], 'p4', 'before'))).toEqual([
      'p1',
      'p3',
      'p2',
      'p5',
      'p4',
      'p6'
    ])
    // Non-contiguous selection p1, p3, p5 dropped after p6
    expect(idsOf(computeReorderedPages(pages, ['p3', 'p5', 'p1'], 'p6', 'after'))).toEqual([
      'p2',
      'p4',
      'p6',
      'p1',
      'p3',
      'p5'
    ])
  })

  it('returns null when dropping onto a page inside the dragged group or invalid inputs', () => {
    const pages = makeItems(4)
    expect(computeReorderedPages(pages, ['p2', 'p3'], 'p2', 'before')).toBeNull()
    expect(computeReorderedPages(pages, ['p2', 'p3'], 'p3', 'after')).toBeNull()
    expect(computeReorderedPages(pages, [], 'p1', 'before')).toBeNull()
    expect(computeReorderedPages(pages, ['p1', 'p2', 'p3', 'p4'], 'p1', 'after')).toBeNull()
  })

  it('supports single-page reordering identically', () => {
    const pages = makeItems(4)
    expect(idsOf(computeReorderedPages(pages, ['p1'], 'p3', 'after'))).toEqual(['p2', 'p3', 'p1', 'p4'])
    expect(idsOf(computeReorderedPages(pages, ['p4'], 'p2', 'before'))).toEqual(['p1', 'p4', 'p2', 'p3'])
  })
})
