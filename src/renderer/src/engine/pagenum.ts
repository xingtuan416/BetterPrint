import type { CSSProperties } from 'react'
import type { PageNumPosition, PageNumStyle, PrintSettings, Sheet } from '../types'

const VALID_POSITIONS = new Set<string>([
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
])

export interface SheetStamp {
  text: string
  position: PageNumPosition
  /** 宿主矩形（mm，左上角原点）：scope='page' 且多页拼版时为对应单元格，其余为整张纸 */
  boxX: number
  boxY: number
  boxW: number
  boxH: number
  marginMm: number
  sizePt: number
}

function safePosition(pos: unknown): PageNumPosition {
  return typeof pos === 'string' && VALID_POSITIONS.has(pos) ? (pos as PageNumPosition) : 'bottom-center'
}

/** 格式化页码文案 */
export function formatPageNum(style: PageNumStyle, n: number, total: number): string {
  switch (style) {
    case 'fraction':
      return `${n} / ${total}`
    case 'dashed':
      return `- ${n} -`
    default:
      return `${n}`
  }
}

/** 将 SheetStamp 转为相对于 `.sheet`（左上角原点）的 CSS 绝对定位样式 */
export function stampCssStyle(stamp: SheetStamp, sheetWmm: number, sheetHmm: number): CSSProperties {
  const style: CSSProperties = { position: 'absolute', fontSize: `${stamp.sizePt}pt` }
  const [vertical, horizontal] = safePosition(stamp.position).split('-')
  if (vertical === 'top') {
    style.top = `${stamp.boxY + stamp.marginMm}mm`
  } else {
    style.bottom = `${sheetHmm - (stamp.boxY + stamp.boxH) + stamp.marginMm}mm`
  }

  if (horizontal === 'left') {
    style.left = `${stamp.boxX + stamp.marginMm}mm`
  } else if (horizontal === 'right') {
    style.right = `${sheetWmm - (stamp.boxX + stamp.boxW) + stamp.marginMm}mm`
  } else {
    style.left = `${stamp.boxX + stamp.boxW / 2}mm`
    style.transform = 'translateX(-50%)'
  }
  return style
}

/**
 * 统一页码印章计算（预览、隐藏打印窗口、矢量 PDF 导出三处共用唯一事实源）：
 * - scope = 'page'：每个逻辑页在各自单元格内独立加印（含多合一末张残页），杜绝拼版页码错位或重叠
 * - scope = 'sheet'：每张非空白打印纸面仅印 1 个纸面页码
 * - 当 start = 0（封面不计页码）且当前页号 <= 0 时自动跳过印制，fraction 分母随 start 偏移对齐
 */
export function computeSheetStamps(
  sheet: Sheet,
  sheetPosIndex: number,
  totalSheets: number,
  pageIndexMap: ReadonlyMap<string, number>,
  totalLogicalPages: number,
  settings: PrintSettings
): SheetStamp[] {
  const pn = settings.pageNumbers
  if (!pn?.enabled) return []

  const contentPlacements = sheet.placements.filter((pl) => pl.page !== null)
  if (contentPlacements.length === 0) return []

  const position = safePosition(pn.position)
  const start = Number.isFinite(pn.start) ? Math.max(0, Math.min(9999, Math.trunc(pn.start))) : 1
  const sizePt = Number.isFinite(pn.size) ? Math.max(6, Math.min(28, Math.round(pn.size))) : 10
  const sheetMarginMm = Math.max(3, Math.min(6, settings.margin))

  if (pn.scope === 'sheet') {
    const n = sheetPosIndex + start
    if (n <= 0) return []
    const denom = Math.max(1, totalSheets + start - 1)
    return [
      {
        text: formatPageNum(pn.style, n, denom),
        position,
        boxX: 0,
        boxY: 0,
        boxW: sheet.wmm,
        boxH: sheet.hmm,
        marginMm: sheetMarginMm,
        sizePt
      }
    ]
  }

  // 按版式类型判定是否为多单元格拼版（避免 2 合 1 / 4 合 1 / 双页 / 紧凑试卷末张仅剩 1 页时页码落到空白纸底）
  const isMultiCell = settings.mode !== 'standard' || settings.perSheet > 1
  const cellMarginMm = isMultiCell
    ? Math.max(2, Math.min(4, settings.margin > 0 ? settings.margin * 0.4 : 2.5))
    : sheetMarginMm
  const denom = Math.max(1, totalLogicalPages + start - 1)

  const stamps: SheetStamp[] = []
  for (const pl of contentPlacements) {
    const pg = pl.page!
    const n = (pageIndexMap.get(pg.id) ?? 1) + start - 1
    if (n <= 0) continue
    stamps.push({
      text: formatPageNum(pn.style, n, denom),
      position,
      boxX: isMultiCell ? pl.cellX : 0,
      boxY: isMultiCell ? pl.cellY : 0,
      boxW: isMultiCell ? pl.cellW : sheet.wmm,
      boxH: isMultiCell ? pl.cellH : sheet.hmm,
      marginMm: cellMarginMm,
      sizePt
    })
  }
  return stamps
}
