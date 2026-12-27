import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildSheets } from '../src/renderer/src/engine/layout'
import { DEFAULT_PRINT_SETTINGS } from '../src/renderer/src/stores/uiStore'
import type { PageItem, PrintSettings } from '../src/renderer/src/types'

// Avoid Vite ?url worker import side-effects in Node test environment
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '' }))

import {
  getPdfSource,
  pinPdfSource,
  prunePdfSources,
  setPdfSource,
  unpinPdfSource
} from '../src/renderer/src/engine/loaders/pdf'
import { exportVectorPdf } from '../src/renderer/src/engine/vectorPdf'

const MM = 72 / 25.4

async function createSamplePdf(labels: string[], pageRotations?: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  labels.forEach((label, idx) => {
    const page = doc.addPage([210 * MM, 297 * MM])
    const rot = pageRotations?.[idx] ?? 0
    if (rot !== 0) page.setRotation(degrees(rot))
    page.drawText(label, { x: 80 * MM, y: 150 * MM, size: 22, font })
  })
  return doc.save()
}

function pdfPagesFor(sourceId: string, count: number, pageRotations?: number[]): PageItem[] {
  return Array.from({ length: count }, (_, i) => {
    const srcRot = pageRotations?.[i] ?? 0
    const swap = srcRot === 90 || srcRot === 270
    return {
      id: `${sourceId}_p${i + 1}`,
      sourceId,
      sourcePage: i + 1,
      kind: 'pdf',
      rotation: 0,
      url: `blob:mock/${sourceId}/${i + 1}`,
      wpx: 1654,
      hpx: 2339,
      wmm: swap ? 297 : 210,
      hmm: swap ? 210 : 297
    }
  })
}

const STANDARD_FONT_URL = path.resolve('node_modules/pdfjs-dist/standard_fonts').replace(/\\/g, '/') + '/'

async function extractTextItems(bytes: Uint8Array, pageNum: number) {
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    standardFontDataUrl: STANDARD_FONT_URL
  })
  const doc = await loadingTask.promise
  try {
    const page = await doc.getPage(pageNum)
    const tc = await page.getTextContent()
    return tc.items as { str: string; transform: number[] }[]
  } finally {
    await loadingTask.destroy()
  }
}

describe('vectorPdf export & pdfSourceStore lifecycle', () => {
  afterEach(() => {
    prunePdfSources(new Set())
  })

  it('preserves top-to-bottom Y ordering in 2-up vertical layout', async () => {
    const srcId = 'vec_2up'
    setPdfSource(srcId, await createSamplePdf(['TOP_PAGE_1', 'BOT_PAGE_2']))
    const pages = pdfPagesFor(srcId, 2)
    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 2 }
    const sheets = buildSheets(pages, s, [])

    const out = await exportVectorPdf(sheets, pages, s)
    const items = await extractTextItems(out, 1)
    const top = items.find((item) => item.str.includes('TOP_PAGE_1'))
    const bot = items.find((item) => item.str.includes('BOT_PAGE_2'))

    expect(top).toBeDefined()
    expect(bot).toBeDefined()
    expect(top!.transform[5]).toBeGreaterThan(bot!.transform[5])
  })

  it('keeps selectable text inside page bounds across all 4 user rotations', async () => {
    const srcId = 'vec_rots'
    setPdfSource(srcId, await createSamplePdf(['ROT_0', 'ROT_90', 'ROT_180', 'ROT_270']))
    const pages = pdfPagesFor(srcId, 4)
    pages[0].rotation = 0
    pages[1].rotation = 90
    pages[2].rotation = 180
    pages[3].rotation = 270

    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 1 }
    const sheets = buildSheets(pages, s, [])
    const out = await exportVectorPdf(sheets, pages, s)

    const labels = ['ROT_0', 'ROT_90', 'ROT_180', 'ROT_270']
    for (let i = 0; i < 4; i++) {
      const items = await extractTextItems(out, i + 1)
      const hit = items.find((item) => item.str.includes(labels[i]))
      expect(hit).toBeDefined()
      const [tx, ty] = [hit!.transform[4], hit!.transform[5]]
      expect(tx).toBeGreaterThan(0)
      expect(tx).toBeLessThan(210 * MM)
      expect(ty).toBeGreaterThan(0)
      expect(ty).toBeLessThan(297 * MM)
    }
  })

  it('respects source PDF /Rotate 90 metadata without clipping out of bounds', async () => {
    const srcId = 'vec_src_rot90'
    setPdfSource(srcId, await createSamplePdf(['SRC_ROT_90'], [90]))
    const pages = pdfPagesFor(srcId, 1, [90])
    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 1 }
    const sheets = buildSheets(pages, s, [])

    const out = await exportVectorPdf(sheets, pages, s)
    const items = await extractTextItems(out, 1)
    const hit = items.find((item) => item.str.includes('SRC_ROT_90'))
    expect(hit).toBeDefined()
    expect(hit!.transform[4]).toBeGreaterThan(0)
    expect(hit!.transform[4]).toBeLessThan(210 * MM)
    expect(hit!.transform[5]).toBeGreaterThan(0)
    expect(hit!.transform[5]).toBeLessThan(297 * MM)
  })

  it('imposes booklet pages and stamps per-page numbers in distinct non-overlapping cells', async () => {
    const srcId = 'vec_booklet'
    const labels = Array.from({ length: 8 }, (_, i) => `BK_P${i + 1}`)
    setPdfSource(srcId, await createSamplePdf(labels))
    const pages = pdfPagesFor(srcId, 8)
    const s: PrintSettings = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'booklet',
      pageNumbers: { enabled: true, start: 1, style: 'plain', position: 'bottom-center', size: 10, scope: 'page' }
    }
    const sheets = buildSheets(pages, s, [])
    const out = await exportVectorPdf(sheets, pages, s)

    const p1Items = await extractTextItems(out, 1)
    const p1Text = p1Items.map((i) => i.str).join(' ')
    const p2Text = (await extractTextItems(out, 2)).map((i) => i.str).join(' ')
    expect(p1Text).toContain('BK_P8')
    expect(p1Text).toContain('BK_P1')
    expect(p2Text).toContain('BK_P2')
    expect(p2Text).toContain('BK_P7')

    const num8 = p1Items.find((i) => i.str.trim() === '8')
    const num1 = p1Items.find((i) => i.str.trim() === '1')
    expect(num8).toBeDefined()
    expect(num1).toBeDefined()
    expect(num1!.transform[4] - num8!.transform[4]).toBeGreaterThan(100 * MM)
  })

  it('stamps exactly one sheet number per sheet when pageNumbers.scope is sheet', async () => {
    const srcId = 'vec_booklet_sheet_scope'
    const labels = Array.from({ length: 4 }, (_, i) => `SH_P${i + 1}`)
    setPdfSource(srcId, await createSamplePdf(labels))
    const pages = pdfPagesFor(srcId, 4)
    const s: PrintSettings = {
      ...DEFAULT_PRINT_SETTINGS,
      mode: 'booklet',
      pageNumbers: { enabled: true, start: 1, style: 'fraction', position: 'bottom-center', size: 10, scope: 'sheet' }
    }
    const sheets = buildSheets(pages, s, [])
    const out = await exportVectorPdf(sheets, pages, s)

    const p1Items = await extractTextItems(out, 1)
    const p2Items = await extractTextItems(out, 2)
    expect(p1Items.filter((i) => i.str.includes('/ 2'))).toHaveLength(1)
    expect(p1Items.some((i) => i.str.includes('1 / 2'))).toBe(true)
    expect(p2Items.some((i) => i.str.includes('2 / 2'))).toBe(true)
  })

  it('handles blank PDF pages (missing /Contents), normalizes inverted CropBox, and deduplicates shared resources', async () => {
    const srcId = 'vec_blank_and_dedup'
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const p1 = doc.addPage([210 * MM, 297 * MM])
    // 逆序对角 CropBox（合法 ISO 32000-1）应被规范化而不产生负缩放翻转
    p1.setCropBox(210 * MM, 297 * MM, -210 * MM, -297 * MM)
    p1.drawText('NORMALIZED_OK', { x: 60 * MM, y: 150 * MM, size: 18, font })
    // 第 2 页故意为空白（无 /Contents）
    doc.addPage([210 * MM, 297 * MM])
    for (let i = 0; i < 8; i++) {
      const pg = doc.addPage([210 * MM, 297 * MM])
      pg.drawText(`DEDUP_${i}`, { x: 60 * MM, y: 150 * MM, size: 14, font })
    }
    setPdfSource(srcId, await doc.save())

    const pages = pdfPagesFor(srcId, 10)
    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 1 }
    const sheets = buildSheets(pages, s, [])
    const out = await exportVectorPdf(sheets, pages, s)

    const p1Items = await extractTextItems(out, 1)
    expect(p1Items.some((item) => item.str.includes('NORMALIZED_OK'))).toBe(true)
    const p2Items = await extractTextItems(out, 2)
    expect(p2Items).toHaveLength(0)

    // 批量 embedPages 应复用同一字体对象，间接对象总数应远低于逐页重复拷贝
    const parsedOut = await PDFDocument.load(out)
    expect(parsedOut.context.enumerateIndirectObjects().length).toBeLessThan(65)
  })

  it('respects source PDF CropBox when smaller than MediaBox', async () => {
    const srcId = 'vec_cropbox'
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const page = doc.addPage([300 * MM, 400 * MM])
    page.setCropBox(45 * MM, 50 * MM, 210 * MM, 297 * MM)
    page.drawText('CROPPED_OK', { x: 100 * MM, y: 180 * MM, size: 18, font })
    setPdfSource(srcId, await doc.save())

    const pages = pdfPagesFor(srcId, 1)
    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 1 }
    const sheets = buildSheets(pages, s, [])
    const out = await exportVectorPdf(sheets, pages, s)

    const items = await extractTextItems(out, 1)
    const hit = items.find((item) => item.str.includes('CROPPED_OK'))
    expect(hit).toBeDefined()
    expect(hit!.transform[4]).toBeGreaterThan(0)
    expect(hit!.transform[4]).toBeLessThan(210 * MM)
  })

  it('rejects encrypted PDF with clear error so caller cleanly falls back to raster export', async () => {
    const srcId = 'vec_encrypted'
    const rawBytes = await createSamplePdf(['SECRET'])
    const rawStr = Buffer.from(rawBytes).toString('latin1')
    const patched = rawStr.replace('/Root ', '/Encrypt << /Filter /Standard /V 2 /R 3 /O <00> /U <00> /P -4 >> /Root ')
    setPdfSource(srcId, new Uint8Array(Buffer.from(patched, 'latin1')))

    const pages = pdfPagesFor(srcId, 1)
    const s: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, mode: 'standard', perSheet: 1 }
    const sheets = buildSheets(pages, s, [])
    await expect(exportVectorPdf(sheets, pages, s)).rejects.toThrow(/加密|回退/)
  })

  it('prunes unreferenced PDF source bytes while protecting pinned in-flight imports', () => {
    setPdfSource('keep_me', new Uint8Array([1, 2, 3]))
    setPdfSource('inflight_me', new Uint8Array([7, 8, 9]))
    setPdfSource('drop_me', new Uint8Array([4, 5, 6]))
    pinPdfSource('inflight_me')

    prunePdfSources(new Set(['keep_me']))
    expect(getPdfSource('keep_me')).toBeDefined()
    expect(getPdfSource('inflight_me')).toBeDefined()
    expect(getPdfSource('drop_me')).toBeUndefined()

    unpinPdfSource('inflight_me')
    prunePdfSources(new Set())
    expect(getPdfSource('keep_me')).toBeUndefined()
    expect(getPdfSource('inflight_me')).toBeUndefined()
  })
})
