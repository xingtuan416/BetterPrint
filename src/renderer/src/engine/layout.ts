import type { Orientation, PaperSize, PageItem, Placement, PrintSettings, Sheet } from '../types'

/** 常用纸张尺寸（短边, 长边）mm */
const PAPER_SIZES: Record<PaperSize, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  Letter: [215.9, 279.4]
}

export const MODE_NAMES: Record<PrintMode_, string> = {
  standard: '常规逐页',
  booklet: '对折小册子',
  book: '双页装订',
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

/** 旋转后的页面物理尺寸（mm），下限保护避免 0 尺寸 PDF 除零产生 NaN */
function rotatedDims(page: PageItem): { pw: number; ph: number } {
  const swap = page.rotation === 90 || page.rotation === 270
  const rawW = swap ? page.hmm : page.wmm
  const rawH = swap ? page.wmm : page.hmm
  return {
    pw: Number.isFinite(rawW) && rawW > 0.1 ? rawW : 0.1,
    ph: Number.isFinite(rawH) && rawH > 0.1 ? rawH : 0.1
  }
}

/** 将页面按缩放规则放入单元格，返回视觉包围盒 */
function placeInCell(
  page: PageItem,
  cx: number,
  cy: number,
  rawCellW: number,
  rawCellH: number,
  s: PrintSettings
): Placement {
  const cellW = Math.max(0.1, rawCellW)
  const cellH = Math.max(0.1, rawCellH)
  const { pw, ph } = rotatedDims(page)
  const fit = Math.min(cellW / pw, cellH / ph)
  const zoomPct = Number.isFinite(s.zoomPercent) ? Math.max(10, Math.min(400, s.zoomPercent)) : 100
  const scale = s.zoomMode === 'fit' ? fit : s.zoomMode === 'actual' ? 1 : fit * (zoomPct / 100)
  const vw = pw * scale
  const vh = ph * scale
  const baseW = Number.isFinite(page.wmm) && page.wmm > 0.1 ? page.wmm : 0.1
  const baseH = Number.isFinite(page.hmm) && page.hmm > 0.1 ? page.hmm : 0.1
  return {
    page,
    rotation: page.rotation,
    cellX: cx,
    cellY: cy,
    cellW,
    cellH,
    renderW: baseW * scale,
    renderH: baseH * scale,
    x: cx + (cellW - vw) / 2,
    y: cy + (cellH - vh) / 2,
    w: vw,
    h: vh
  }
}

function blankPlacement(cx: number, cy: number, cellW: number, cellH: number): Placement {
  return {
    page: null,
    rotation: 0,
    cellX: cx,
    cellY: cy,
    cellW,
    cellH,
    x: cx,
    y: cy,
    w: cellW,
    h: cellH,
    renderW: cellW,
    renderH: cellH
  }
}

/** 校验自定义页码范围输入，返回友好的中文错误提示；无异常时返回 null */
export function describeRangeIssue(rangeText: string, totalPages: number): string | null {
  const trimmed = (typeof rangeText === 'string' ? rangeText : '').trim()
  if (!trimmed) return null
  let matchedCount = 0
  for (const part of trimmed.split(/[,，]/)) {
    const t = part.trim()
    if (!t) continue
    const m = t.match(/^(\d*)(\s*-\s*(\d*))?$/)
    if (!m) return `无法识别「${t}」（格式示例：1-3, 5, 8-）`
    const hasDash = m[2] !== undefined
    if (hasDash && !m[1] && !m[3]) return '「-」缺少起始或结束页码（示例：1-3 或 8-）'
    const a = m[1] ? parseInt(m[1], 10) : 1
    const b = hasDash ? (m[3] ? parseInt(m[3], 10) : totalPages) : a
    if (a < 1 || (m[3] && b < 1)) return '页码需从 1 开始'
    if (hasDash && m[1] && m[3] && a > b) return `区间「${t}」起始页大于结束页`
    if (totalPages > 0) {
      const lo = Math.max(1, a)
      const hi = Math.min(totalPages, b)
      if (lo <= hi) matchedCount += hi - lo + 1
    }
  }
  if (totalPages > 0 && matchedCount === 0) {
    return `未匹配到有效页码（当前共 ${totalPages} 页）`
  }
  return null
}

/** 解析页面范围：all / selected / 自定义 "1-3,5,8-" */
export function resolveRangePages(
  pages: PageItem[],
  s: PrintSettings,
  selectedIds: string[]
): PageItem[] {
  if (s.rangeMode === 'selected') {
    const sel = new Set(selectedIds)
    return pages.filter((p) => sel.has(p.id))
  }
  if (s.rangeMode === 'custom') {
    const text = typeof s.rangeText === 'string' ? s.rangeText : ''
    const total = pages.length
    const marks = new Set<number>()
    for (const part of text.split(/[,，]/)) {
      const t = part.trim()
      if (!t) continue
      const m = t.match(/^(\d*)(\s*-\s*(\d*))?$/)
      if (!m) continue
      const hasDash = m[2] !== undefined
      if (hasDash && !m[1] && !m[3]) continue
      const a = m[1] ? parseInt(m[1], 10) : 1
      const b = hasDash ? (m[3] ? parseInt(m[3], 10) : total) : a
      if (a < 1 || (m[3] && b < 1)) continue
      for (let i = Math.max(1, a); i <= Math.min(total, b); i++) marks.add(i)
    }
    return pages.filter((_, idx) => marks.has(idx + 1))
  }
  return pages
}

/** 标准打印：每面 1 / 2 / 4 页，按阅读顺序（横向 2 页/面左右并排，纵向 2 页/面上下排布） */
function standardSheets(list: PageItem[], s: PrintSettings): Sheet[] {
  const { w: W, h: H } = paperSizeMm(s.paper, s.orientation)
  // 防御损坏配置传入 0 / 负数 / NaN 引发死循环
  const per: 1 | 2 | 4 = s.perSheet === 2 || s.perSheet === 4 ? s.perSheet : 1
  const cols = per === 4 ? 2 : per === 2 && s.orientation === 'landscape' ? 2 : 1
  const rows = per === 4 ? 2 : per === 2 && s.orientation === 'landscape' ? 1 : per
  const m = Number.isFinite(s.margin) ? Math.max(0, Math.min(40, s.margin)) : 8
  const gap = Math.min(6, Math.max(2, m))
  const cellW = Math.max(1, (W - 2 * m - gap * (cols - 1)) / cols)
  const cellH = Math.max(1, (H - 2 * m - gap * (rows - 1)) / rows)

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
  const m = Number.isFinite(s.margin) ? Math.max(0, Math.min(40, s.margin)) : 8
  const cellW = Math.max(1, (W - 2 * m) / 2)
  const cellH = Math.max(1, H - 2 * m)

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

/** 书页打印：每面 2 页按阅读顺序，方向可选，含双面镜像装订线（正面在左、背面自动镜像到右） */
function bookSheets(
  list: PageItem[],
  s: PrintSettings,
  rawGutter: number,
  direction: 'vertical' | 'horizontal'
): Sheet[] {
  const orientation = direction === 'horizontal' ? 'landscape' : 'portrait'
  const { w: W, h: H } = paperSizeMm(s.paper, orientation)
  const m = Number.isFinite(s.margin) ? Math.max(0, Math.min(40, s.margin)) : 8
  const gutter = Number.isFinite(rawGutter) ? Math.max(0, Math.min(30, rawGutter)) : 0
  const cols = direction === 'horizontal' ? 2 : 1
  const rows = direction === 'horizontal' ? 1 : 2
  const gap = Math.min(6, Math.max(2, m))
  const cellW = Math.max(1, (W - 2 * m - gutter - gap * (cols - 1)) / cols)
  const cellH = Math.max(1, (H - 2 * m - gap * (rows - 1)) / rows)

  const sheets: Sheet[] = []
  for (let i = 0; i < list.length; i += 2) {
    const isBack = sheets.length % 2 === 1
    const startX = isBack ? m : m + gutter
    const chunk = list.slice(i, i + 2)
    const placements: Placement[] = []
    chunk.forEach((page, j) => {
      const cx = startX + (j % cols) * (cellW + gap)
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
      return bookSheets(list, s, s.gutter, s.bookDirection)
    case 'exam':
      return s.examStyle === 'fold'
        ? saddleSheets(list, s, 'A3')
        : bookSheets(list, s, 0, 'vertical')
    default:
      return standardSheets(list, s)
  }
}
