import type { Orientation, PaperSize, PageItem, Placement, PrintSettings, Sheet } from '../types'

/** 常用纸张尺寸（短边, 长边）mm */
export const PAPER_SIZES: Record<PaperSize, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  Letter: [215.9, 279.4]
}

export const MODE_NAMES: Record<PrintMode_, string> = {
  standard: '标准打印',
  booklet: '小册子打印',
  book: '书页打印',
  exam: '试卷打印'
}
type PrintMode_ = PrintSettings['mode']

/** 各打印模式实际生效的纸张与方向 */
export function effectivePaperOrientation(s: PrintSettings): { paper: PaperSize; orientation: Orientation } {
  switch (s.mode) {
    case 'booklet':
      return { paper: s.paper, orientation: 'landscape' }
    case 'book':
      return { paper: s.paper, orientation: s.bookDirection === 'horizontal' ? 'landscape' : 'portrait' }
    case 'exam':
      return s.examStyle === 'fold'
        ? { paper: 'A3', orientation: 'landscape' }
        : { paper: s.paper, orientation: 'portrait' }
    default:
      return { paper: s.paper, orientation: s.orientation }
  }
}

export function paperSizeMm(paper: PaperSize, orientation: Orientation): { w: number; h: number } {
  const [short_, long_] = PAPER_SIZES[paper] ?? PAPER_SIZES.A4
  return orientation === 'portrait' ? { w: short_, h: long_ } : { w: long_, h: short_ }
}

/** 旋转后的页面物理尺寸（mm） */
function rotatedDims(page: PageItem): { pw: number; ph: number } {
  const swap = page.rotation === 90 || page.rotation === 270
  return { pw: swap ? page.hmm : page.wmm, ph: swap ? page.wmm : page.hmm }
}

/** 将页面按缩放规则放入单元格，返回视觉包围盒 */
function placeInCell(
  page: PageItem,
  cx: number,
  cy: number,
  cellW: number,
  cellH: number,
  s: PrintSettings
): Placement {
  const { pw, ph } = rotatedDims(page)
  const fit = Math.min(cellW / pw, cellH / ph)
  const scale =
    s.zoomMode === 'fit' ? fit : s.zoomMode === 'actual' ? 1 : fit * (s.zoomPercent / 100)
  const vw = pw * scale
  const vh = ph * scale
  return {
    page,
    rotation: page.rotation,
    renderW: page.wmm * scale,
    renderH: page.hmm * scale,
    x: cx + (cellW - vw) / 2,
    y: cy + (cellH - vh) / 2,
    w: vw,
    h: vh
  }
}

function blankPlacement(cx: number, cy: number, cellW: number, cellH: number): Placement {
  return { page: null, rotation: 0, x: cx, y: cy, w: cellW, h: cellH, renderW: cellW, renderH: cellH }
}

/** 解析页面范围（F5-9）：all / selected / 自定义 "1-3,5,8-" */
export function resolveRangePages(
  pages: PageItem[],
  s: PrintSettings,
  selectedIds: string[]
): PageItem[] {
  if (s.rangeMode === 'selected') return pages.filter((p) => selectedIds.includes(p.id))
  if (s.rangeMode === 'custom') {
    const total = pages.length
    const marks = new Set<number>()
    for (const part of s.rangeText.split(/[,，]/)) {
      const t = part.trim()
      if (!t) continue
      const m = t.match(/^(\d*)(\s*-\s*(\d*))?$/)
      if (!m) continue
      const hasDash = m[2] !== undefined
      const a = m[1] ? parseInt(m[1], 10) : 1
      const b = hasDash ? (m[3] ? parseInt(m[3], 10) : total) : a
      for (let i = Math.max(1, a); i <= Math.min(total, b); i++) marks.add(i)
    }
    return pages.filter((_, idx) => marks.has(idx + 1))
  }
  return pages
}

/** 标准打印：每面 1 / 2 / 4 页，按阅读顺序 */
function standardSheets(list: PageItem[], s: PrintSettings): Sheet[] {
  const { w: W, h: H } = paperSizeMm(s.paper, s.orientation)
  const per = s.perSheet
  const cols = per === 4 ? 2 : 1
  const rows = per === 4 ? 2 : per
  const m = s.margin
  const gap = Math.min(6, Math.max(2, m))
  const cellW = (W - 2 * m - gap * (cols - 1)) / cols
  const cellH = (H - 2 * m - gap * (rows - 1)) / rows

  const sheets: Sheet[] = []
  for (let i = 0; i < list.length; i += per) {
    const chunk = list.slice(i, i + per)
    const placements: Placement[] = []
    chunk.forEach((page, j) => {
      const cx = m + (j % cols) * (cellW + gap)
      const cy = m + Math.floor(j / cols) * (cellH + gap)
      placements.push(placeInCell(page, cx, cy, cellW, cellH, s))
    })
    sheets.push({ index: sheets.length, wmm: W, hmm: H, placements })
  }
  return sheets
}

/**
 * 骑马钉 imposition（小册子 / 试卷 A3 对折共用）：
 * 补空页至 4 的倍数，第 j 张纸正面 [N-2j, 2j+1] 背面 [2j+2, N-2j-1]（1 起始页码）。
 */
function saddleSheets(list: PageItem[], s: PrintSettings, paper: PaperSize): Sheet[] {
  const { w: W, h: H } = paperSizeMm(paper, 'landscape')
  const m = s.margin
  const cellW = (W - 2 * m) / 2
  const cellH = H - 2 * m

  const padded: (PageItem | null)[] = [...list]
  while (padded.length % 4 !== 0) padded.push(null)
  const N = padded.length

  const sheets: Sheet[] = []
  const sheetCount = N / 4
  for (let j = 0; j < sheetCount; j++) {
    const front = [padded[N - 2 * j - 1], padded[2 * j]]
    const back = [padded[2 * j + 1], padded[N - 2 * j - 2]]
    for (const pair of [front, back]) {
      const placements = pair.map((page, k) =>
        page ? placeInCell(page, m + k * cellW, m, cellW, cellH, s) : blankPlacement(m + k * cellW, m, cellW, cellH)
      )
      sheets.push({ index: sheets.length, wmm: W, hmm: H, placements })
    }
  }
  return sheets
}

/** 书页打印：每面 2 页按阅读顺序，方向可选，含装订线 */
function bookSheets(list: PageItem[], s: PrintSettings, gutter: number): Sheet[] {
  const orientation = s.bookDirection === 'horizontal' ? 'landscape' : 'portrait'
  const { w: W, h: H } = paperSizeMm(s.paper, orientation)
  const m = s.margin
  const bindLeft = m + gutter
  const cols = s.bookDirection === 'horizontal' ? 2 : 1
  const rows = s.bookDirection === 'horizontal' ? 1 : 2
  const gap = Math.min(6, Math.max(2, m))
  const cellW = (W - bindLeft - m - gap * (cols - 1)) / cols
  const cellH = (H - 2 * m - gap * (rows - 1)) / rows

  const sheets: Sheet[] = []
  for (let i = 0; i < list.length; i += 2) {
    const chunk = list.slice(i, i + 2)
    const placements: Placement[] = []
    chunk.forEach((page, j) => {
      const cx = bindLeft + (j % cols) * (cellW + gap)
      const cy = m + Math.floor(j / cols) * (cellH + gap)
      placements.push(placeInCell(page, cx, cy, cellW, cellH, s))
    })
    sheets.push({ index: sheets.length, wmm: W, hmm: H, placements })
  }
  return sheets
}

/** 打印布局引擎：页面列表 + 设置 → 纸张序列（imposition） */
export function buildSheets(pages: PageItem[], s: PrintSettings, selectedIds: string[]): Sheet[] {
  const list = resolveRangePages(pages, s, selectedIds)
  if (list.length === 0) return []

  switch (s.mode) {
    case 'standard':
      return standardSheets(list, s)
    case 'booklet':
      return saddleSheets(list, s, s.paper)
    case 'book':
      return bookSheets(list, s, s.gutter)
    case 'exam':
      return s.examStyle === 'fold'
        ? saddleSheets(list, s, 'A3')
        : bookSheets(list, s, 0)
  }
}
