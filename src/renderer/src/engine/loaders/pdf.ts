import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, scaleForTarget } from '../raster'
import { deletePdfSource, nextId, pinPdfSource, setPdfSource, unpinPdfSource } from './store'

export { getPdfSource, pinPdfSource, prunePdfSources, setPdfSource, unpinPdfSource } from './store'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/** 加载 PDF：逐页按打印意图渲染为约 200DPI 位图，保留源字节供矢量导出并随页释放 pdfjs 内部缓存 */
export async function loadPdfPages(data: Uint8Array): Promise<PageItem[]> {
  const isBrowser = typeof window !== 'undefined'
  const loadingTask = pdfjs.getDocument({
    data: data.slice(),
    ...(isBrowser
      ? {
          cMapUrl: './pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: './pdfjs/standard_fonts/',
          wasmUrl: './pdfjs/wasm/',
          iccUrl: './pdfjs/iccs/'
        }
      : {})
  })

  const doc = await loadingTask.promise
  if (doc.numPages === 0) {
    await loadingTask.destroy()
    return []
  }

  const sourceId = nextId('src')
  pinPdfSource(sourceId)
  setPdfSource(sourceId, data.slice())
  const pages: PageItem[] = []

  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      try {
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: scaleForTarget(Math.max(base.width, base.height)) })
        const canvas = createWhiteCanvas(viewport.width, viewport.height)
        try {
          const ctx = canvas.getContext('2d')!
          await page.render({ canvas, canvasContext: ctx, viewport, intent: 'print' }).promise
          const bitmap = await canvasToBitmap(canvas)
          pages.push({
            id: nextId('pg'),
            sourceId,
            sourcePage: i,
            kind: 'pdf',
            rotation: 0,
            url: bitmap.url,
            wpx: bitmap.wpx,
            hpx: bitmap.hpx,
            wmm: (base.width * MM_PER_INCH) / 72,
            hmm: (base.height * MM_PER_INCH) / 72
          })
        } finally {
          canvas.width = 0
          canvas.height = 0
        }
      } finally {
        page.cleanup()
      }
    }
  } catch (err) {
    for (const p of pages) URL.revokeObjectURL(p.url)
    unpinPdfSource(sourceId)
    deletePdfSource(sourceId)
    throw err
  } finally {
    await loadingTask.destroy()
  }

  return pages
}
