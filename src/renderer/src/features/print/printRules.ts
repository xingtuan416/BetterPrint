import type { PrintRenderPayload } from '../../../../shared/ipc'
import { effectivePaperOrientation } from '../../engine/layout'
import { computeSheetStamps } from '../../engine/pagenum'
import type { PageItem, PrintSettings, Sheet } from '../../types'

export type PrintBatch = 'front' | 'back' | 'all' | 'single'

const STAGE_CHUNK_MAX_BYTES = 16 * 1024 * 1024 // 每次分片不超过 16 MB，远离 128 MB Mojo IPC 上限
let stageSeq = 1

/**
 * 自动双面打印机的翻转边规则（仅用于打印机自带自动双面功能）：
 * - 横向纸左右翻页（小册子 / A3 对折试卷 / 双页左右排列 / 横向常规文档）→ 沿短边翻转
 * - 纵向纸左右翻页（常规纵向课本 / 双页上下排列 / 紧凑 2 合 1 试卷）→ 沿长边翻转
 */
export function getAutoDuplexFlipEdge(settings: PrintSettings): 'short' | 'long' {
  return effectivePaperOrientation(settings).orientation === 'landscape' ? 'short' : 'long'
}

export function getDuplexFlipHint(settings: PrintSettings): string {
  return getAutoDuplexFlipEdge(settings) === 'short' ? '自动双面请选：沿短边翻转' : '自动双面请选：沿长边翻转'
}

/** 根据总打印面数计算单份双面物理纸张数 */
export function getPhysicalSheetCount(sidesCount: number): number {
  return Math.ceil(sidesCount / 2)
}

/**
 * 按批次筛选待打印的纸张面序列（正面=偶数下标，反面=奇数下标，支持逆序）：
 * - copies === 1：奇数面末页背面为空白不浪费一次进纸
 * - copies > 1（手动双面多份）：自动为每份补齐空白背面并在软件层展开全部份数（发送打印时传 copies=1）
 */
export function pickBatchSheets(
  sheets: Sheet[],
  batch: PrintBatch,
  reverse = false,
  sheetIndex?: number,
  copies = 1
): Sheet[] {
  if (sheets.length === 0) return []
  if (batch === 'all') return sheets
  if (batch === 'single') {
    const idx = Math.min(Math.max(0, sheetIndex ?? 0), sheets.length - 1)
    return [sheets[idx]]
  }

  const safeCopies = Math.max(1, Math.min(999, Math.trunc(copies)))
  if (safeCopies === 1) {
    const picked = sheets.filter((_, i) => (batch === 'front' ? i % 2 === 0 : i % 2 === 1))
    return reverse ? picked.toReversed() : picked
  }

  const padded: Sheet[] =
    sheets.length % 2 === 1
      ? [
          ...sheets,
          {
            index: sheets.length,
            wmm: sheets[0].wmm,
            hmm: sheets[0].hmm,
            placements: []
          }
        ]
      : sheets

  const perCopy = padded.filter((_, i) => (batch === 'front' ? i % 2 === 0 : i % 2 === 1))
  const expanded: Sheet[] = []
  for (let c = 0; c < safeCopies; c++) {
    expanded.push(...perCopy)
  }
  return reverse ? expanded.toReversed() : expanded
}

function buildSerializedSheets(
  targetSheets: Sheet[],
  pageIndexMap: ReadonlyMap<string, number>,
  totalLogicalPages: number,
  totalSheetCount: number,
  settings: PrintSettings,
  includeStamps: boolean
): PrintRenderPayload['sheets'] {
  return targetSheets.map((sheet) => ({
    wmm: sheet.wmm,
    hmm: sheet.hmm,
    placements: sheet.placements
      .filter((pl): pl is typeof pl & { page: PageItem } => pl.page !== null)
      .map((pl) => ({
        imageKey: pl.page.id,
        rotation: pl.rotation,
        cellX: pl.cellX,
        cellY: pl.cellY,
        cellW: pl.cellW,
        cellH: pl.cellH,
        x: pl.x,
        y: pl.y,
        w: pl.w,
        h: pl.h,
        renderW: pl.renderW,
        renderH: pl.renderH
      })),
    stamps: includeStamps
      ? computeSheetStamps(sheet, sheet.index, totalSheetCount, pageIndexMap, totalLogicalPages, settings)
      : []
  }))
}

/** 分片将去重页面位图上传至主进程暂存目录（<=16 MB/片），返回轻量化 PrintRenderPayload，彻底规避 128 MB IPC 上限 */
export async function stageAndSerializeForPrintWindow(
  targetSheets: Sheet[],
  wmm: number,
  hmm: number,
  pageIndexMap: ReadonlyMap<string, number>,
  totalLogicalPages: number,
  totalSheetCount: number,
  settings: PrintSettings,
  includeStamps = true
): Promise<PrintRenderPayload> {
  const uniquePages = new Map<string, PageItem>()
  for (const s of targetSheets) {
    for (const pl of s.placements) {
      if (pl.page && !uniquePages.has(pl.page.id)) {
        uniquePages.set(pl.page.id, pl.page)
      }
    }
  }

  const stageId = `stg_${Date.now().toString(36)}_${stageSeq++}`
  let chunk: Record<string, Uint8Array> = {}
  let chunkBytes = 0

  try {
    for (const [id, page] of uniquePages.entries()) {
      const res = await fetch(page.url)
      if (!res.ok) throw new Error(`读取页面图像失败（第 ${page.sourcePage} 页）`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      if (chunkBytes > 0 && chunkBytes + bytes.byteLength > STAGE_CHUNK_MAX_BYTES) {
        await window.api.stagePrintImages(stageId, chunk)
        chunk = {}
        chunkBytes = 0
      }
      chunk[id] = bytes
      chunkBytes += bytes.byteLength
    }
    if (chunkBytes > 0) {
      await window.api.stagePrintImages(stageId, chunk)
    }
  } catch (err) {
    await window.api.releasePrintStage(stageId).catch(() => {})
    throw err
  }

  return {
    wmm,
    hmm,
    grayscale: settings.grayscale,
    stageId,
    sheets: buildSerializedSheets(
      targetSheets,
      pageIndexMap,
      totalLogicalPages,
      totalSheetCount,
      settings,
      includeStamps
    )
  }
}
