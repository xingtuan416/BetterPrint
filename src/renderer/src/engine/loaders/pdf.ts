import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, scaleForTarget } from '../raster'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

let uid = 0
export function nextId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(uid++).toString(36)}`
}

/** 加载 PDF：逐页渲染为约 200DPI 的位图 */
export async function loadPdfPages(data: Uint8Array): Promise<PageItem[]> {
  // pdfjs 可能转移缓冲区，传入副本
  const doc = await pdfjs.getDocument({ data: data.slice() }).promise
  const sourceId = nextId('src')
  const pages: PageItem[] = []

  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: scaleForTarget(Math.max(base.width, base.height)) })
      const canvas = createWhiteCanvas(viewport.width, viewport.height)
      const ctx = canvas.getContext('2d')!
      await page.render({ canvasContext: ctx, viewport }).promise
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
    }
  } finally {
    await doc.destroy()
  }

  return pages
}
