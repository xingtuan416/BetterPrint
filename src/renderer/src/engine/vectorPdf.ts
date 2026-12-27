import {
  clip,
  degrees,
  endPath,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  StandardFonts,
  type PDFPage
} from 'pdf-lib'
import { getPdfSource } from './loaders/store'
import { computeSheetStamps, type SheetStamp } from './pagenum'
import type { PageItem, Placement, PrintSettings, Sheet } from '../types'

/** mm → PDF 点（1pt = 1/72 英寸） */
const MM = 72 / 25.4

interface BoxRect {
  left: number
  bottom: number
  right: number
  top: number
}

interface EmbeddedEntry {
  kind: 'embedded' | 'blank' | 'raster'
  embedded?: Awaited<ReturnType<PDFDocument['embedPage']>>
  srcRot: number
}

interface Caches {
  pages: Map<string, EmbeddedEntry>
  jpgs: Map<string, Awaited<ReturnType<PDFDocument['embedJpg']>>>
}

function normalizeRect(r: { x: number; y: number; width: number; height: number }): BoxRect {
  const x1 = r.x
  const x2 = r.x + r.width
  const y1 = r.y
  const y2 = r.y + r.height
  return {
    left: Math.min(x1, x2),
    bottom: Math.min(y1, y2),
    right: Math.max(x1, x2),
    top: Math.max(y1, y2)
  }
}

/** 按 ISO 32000-1 §14.11.2.1 规范化并对 CropBox 与 MediaBox 求交集，防止负宽高翻转或越界畸变 */
function getEffectiveVisibleBox(srcPage: PDFPage): BoxRect {
  const media = normalizeRect(srcPage.getMediaBox())
  const crop = normalizeRect(srcPage.getCropBox())
  const inter: BoxRect = {
    left: Math.max(media.left, crop.left),
    bottom: Math.max(media.bottom, crop.bottom),
    right: Math.min(media.right, crop.right),
    top: Math.min(media.top, crop.top)
  }
  if (inter.right - inter.left > 0.5 && inter.top - inter.bottom > 0.5) {
    return inter
  }
  return media
}

/** 判断源 PDF 页是否为合法空白页（缺失 /Contents 或为空数组） */
function isBlankPdfPage(srcPage: PDFPage): boolean {
  const contents = srcPage.node.Contents()
  if (!contents) return true
  if (contents instanceof PDFArray && contents.size() === 0) return true
  return false
}

/** 检测源页是否存在非 Link 的可见批注/签章/表单组件（pdf-lib embedPage 会丢弃 /Annots） */
function hasVisibleNonLinkAnnotations(srcDoc: PDFDocument, srcPage: PDFPage): boolean {
  const annots = srcPage.node.Annots()
  if (!annots) return false
  for (let i = 0; i < annots.size(); i++) {
    const obj = srcDoc.context.lookup(annots.get(i))
    if (!(obj instanceof PDFDict)) continue
    const subtype = obj.get(PDFName.of('Subtype'))
    if (subtype instanceof PDFName && subtype.decodeText() === 'Link') continue
    return true
  }
  return false
}

/**
 * 矢量拼版导出：
 * - 按 sourceId 批量调用 out.embedPages() 复用单一 PDFObjectCopier，避免共享字体/图片被重复拷贝 N 次
 * - 兼容合法空白页（跳过绘制不崩）、规范化 CropBox ∩ MediaBox
 * - 遇到含可见批注/表单的页面自动尝试展平或仅该页回退位图，遇到混排中的单份加密 PDF 仅该源回退位图
 */
export async function exportVectorPdf(
  sheets: Sheet[],
  rangePages: PageItem[],
  settings: PrintSettings
): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  out.setTitle('BetterPrint')
  out.setProducer('BetterPrint')
  const font = await out.embedFont(StandardFonts.Helvetica)
  const cache: Caches = {
    pages: new Map(),
    jpgs: new Map()
  }

  // 1. 预扫描所有待嵌 PDF 页面，按 sourceId 分组以执行单次批量 embedPages
  const bySource = new Map<string, PageItem[]>()
  const seenPageIds = new Set<string>()
  for (const sheet of sheets) {
    for (const pl of sheet.placements) {
      const pg = pl.page
      if (!pg || pg.kind !== 'pdf' || seenPageIds.has(pg.id)) continue
      seenPageIds.add(pg.id)
      if (!getPdfSource(pg.sourceId)) continue
      let list = bySource.get(pg.sourceId)
      if (!list) {
        list = []
        bySource.set(pg.sourceId, list)
      }
      list.push(pg)
    }
  }

  const totalPdfSources = bySource.size
  let encryptedCount = 0

  for (const [sourceId, items] of bySource.entries()) {
    const bytes = getPdfSource(sourceId)
    if (!bytes) continue

    let src: PDFDocument
    try {
      src = await PDFDocument.load(bytes)
    } catch {
      encryptedCount++
      const canFallbackRaster = totalPdfSources > 1 && items.every((p) => Boolean(p.url))
      if (!canFallbackRaster) {
        throw new Error('加密或受保护 PDF 无法矢量直嵌，已回退位图导出')
      }
      for (const pg of items) cache.pages.set(pg.id, { kind: 'raster', srcRot: 0 })
      continue
    }

    if (src.isEncrypted) {
      encryptedCount++
      const canFallbackRaster = totalPdfSources > 1 && items.every((p) => Boolean(p.url))
      if (!canFallbackRaster) {
        throw new Error('加密 PDF 无法矢量直嵌，已回退位图导出')
      }
      for (const pg of items) cache.pages.set(pg.id, { kind: 'raster', srcRot: 0 })
      continue
    }

    // 若源 PDF 含交互式表单，先展平到页面内容流中以免 embedPages 丢弃填报内容
    try {
      const form = src.getForm()
      if (form.getFields().length > 0) {
        form.flatten()
      }
    } catch {
      // 展平失败时由后续可见批注检查触发单页位图回退
    }

    const pagesToEmbed: PDFPage[] = []
    const boxesToEmbed: BoxRect[] = []
    const embedTargets: { pg: PageItem; srcRot: number }[] = []

    for (const pg of items) {
      const idx = Math.max(0, Math.min(src.getPageCount() - 1, pg.sourcePage - 1))
      const srcPage = src.getPage(idx)
      if (isBlankPdfPage(srcPage)) {
        cache.pages.set(pg.id, { kind: 'blank', srcRot: 0 })
        continue
      }
      if (hasVisibleNonLinkAnnotations(src, srcPage) && pg.url) {
        cache.pages.set(pg.id, { kind: 'raster', srcRot: 0 })
        continue
      }
      const srcRot = ((srcPage.getRotation().angle % 360) + 360) % 360
      pagesToEmbed.push(srcPage)
      boxesToEmbed.push(getEffectiveVisibleBox(srcPage))
      embedTargets.push({ pg, srcRot })
    }

    if (pagesToEmbed.length > 0) {
      const embeddedList = await out.embedPages(pagesToEmbed, boxesToEmbed)
      for (let i = 0; i < embedTargets.length; i++) {
        const { pg, srcRot } = embedTargets[i]
        cache.pages.set(pg.id, { kind: 'embedded', embedded: embeddedList[i], srcRot })
      }
    }
  }

  if (totalPdfSources > 0 && encryptedCount === totalPdfSources) {
    throw new Error('加密 PDF 无法矢量直嵌，已回退位图导出')
  }

  const pageIndexMap = new Map(rangePages.map((p, i) => [p.id, i + 1] as const))

  for (let sheetIdx = 0; sheetIdx < sheets.length; sheetIdx++) {
    const sheet = sheets[sheetIdx]
    const page = out.addPage([sheet.wmm * MM, sheet.hmm * MM])
    for (const pl of sheet.placements) {
      if (!pl.page) continue
      const entry = cache.pages.get(pl.page.id)
      if (entry?.kind === 'blank') continue
      if (entry?.kind === 'embedded' && entry.embedded) {
        drawEmbeddedVectorPage(entry.embedded, entry.srcRot, pl, sheet.hmm, page)
      } else {
        await drawRasterPage(out, cache, pl, sheet.hmm, page)
      }
    }

    const stamps = computeSheetStamps(sheet, sheetIdx, sheets.length, pageIndexMap, rangePages.length, settings)
    for (const st of stamps) {
      drawStamp(page, sheet.hmm, st, font)
    }
  }

  return out.save({ useObjectStreams: true })
}

function withCellClip(
  page: ReturnType<PDFDocument['addPage']>,
  pl: Placement,
  sheetHmm: number,
  draw: () => void
): void {
  const cx = pl.cellX * MM
  const cy = (sheetHmm - pl.cellY - pl.cellH) * MM
  const cw = pl.cellW * MM
  const ch = pl.cellH * MM
  page.pushOperators(pushGraphicsState(), rectangle(cx, cy, cw, ch), clip(), endPath())
  try {
    draw()
  } finally {
    page.pushOperators(popGraphicsState())
  }
}

function drawEmbeddedVectorPage(
  embedded: Awaited<ReturnType<PDFDocument['embedPage']>>,
  srcRot: number,
  pl: Placement,
  sheetHmm: number,
  page: ReturnType<PDFDocument['addPage']>
): void {
  const rawSwap = srcRot === 90 || srcRot === 270
  const rawW = (rawSwap ? pl.renderH : pl.renderW) * MM
  const rawH = (rawSwap ? pl.renderW : pl.renderH) * MM
  const totalCw = (srcRot + pl.rotation) % 360
  const { x, y, rot } = rotationOrigin(pl, sheetHmm, rawW, rawH, totalCw)
  const xScale = rawW / Math.max(0.1, embedded.width)
  const yScale = rawH / Math.max(0.1, embedded.height)
  withCellClip(page, pl, sheetHmm, () => {
    page.drawPage(embedded, { x, y, xScale, yScale, rotate: degrees(rot) })
  })
}

/** 位图来源页（Word 转换 / 图片 / 批注页回退）：JPEG 嵌入，按单元格裁剪 */
async function drawRasterPage(
  out: PDFDocument,
  cache: Caches,
  pl: Placement,
  sheetHmm: number,
  page: ReturnType<PDFDocument['addPage']>
): Promise<void> {
  const pg = pl.page!
  let img = cache.jpgs.get(pg.id)
  if (!img) {
    const res = await fetch(pg.url)
    const bytes = await res.arrayBuffer()
    img = await out.embedJpg(bytes)
    cache.jpgs.set(pg.id, img)
  }
  const w = pl.renderW * MM
  const h = pl.renderH * MM
  const { x, y, rot } = rotationOrigin(pl, sheetHmm, w, h, pl.rotation)
  withCellClip(page, pl, sheetHmm, () => {
    page.drawImage(img!, { x, y, width: w, height: h, rotate: degrees(rot) })
  })
}

function rotationOrigin(
  pl: Placement,
  sheetHmm: number,
  w: number,
  h: number,
  cwRotation: number
): { x: number; y: number; rot: number } {
  const rot = (360 - (((cwRotation % 360) + 360) % 360)) % 360
  const X = pl.x * MM
  const Y = (sheetHmm - pl.y - pl.h) * MM
  switch (rot) {
    case 90:
      return { x: X + h, y: Y, rot }
    case 180:
      return { x: X + w, y: Y + h, rot }
    case 270:
      return { x: X, y: Y + w, rot }
    default:
      return { x: X, y: Y, rot: 0 }
  }
}

function drawStamp(
  page: ReturnType<PDFDocument['addPage']>,
  sheetHmm: number,
  stamp: SheetStamp,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>
): void {
  const bx = stamp.boxX * MM
  const bw = stamp.boxW * MM
  const byTop = (sheetHmm - stamp.boxY) * MM
  const byBot = (sheetHmm - stamp.boxY - stamp.boxH) * MM
  const m = stamp.marginMm * MM
  const size = stamp.sizePt
  const width = font.widthOfTextAtSize(stamp.text, size)
  const [vert, horiz] = stamp.position.split('-')
  const y = vert === 'top' ? byTop - m - size : byBot + m
  let x: number
  if (horiz === 'left') x = bx + m
  else if (horiz === 'right') x = bx + bw - m - width
  else x = bx + (bw - width) / 2
  page.drawText(stamp.text, { x, y, size, font, color: rgb(0, 0, 0) })
}
