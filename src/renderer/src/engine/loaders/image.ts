import { getFileExt } from '../../../../shared/formats'
import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, TARGET_LONG_EDGE } from '../raster'
import { nextId } from './store'

/** 图片按 200DPI 折算物理尺寸（确保异常时同样释放 ImageBitmap 与 canvas 显存） */
export async function loadImagePages(data: Uint8Array, name: string): Promise<PageItem[]> {
  const ext = getFileExt(name)
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  const blob = new Blob([data.slice().buffer as ArrayBuffer], { type: mime })

  const sourceId = nextId('src')
  const image = await createImageBitmap(blob)
  let canvas: HTMLCanvasElement | null = null

  try {
    const long = Math.max(image.width, image.height)
    const scale = long > TARGET_LONG_EDGE ? TARGET_LONG_EDGE / long : 1
    canvas = createWhiteCanvas(image.width * scale, image.height * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)

    const bitmap = await canvasToBitmap(canvas, 0.94)
    const page: PageItem = {
      id: nextId('pg'),
      sourceId,
      sourcePage: 1,
      kind: 'image',
      rotation: 0,
      url: bitmap.url,
      wpx: bitmap.wpx,
      hpx: bitmap.hpx,
      wmm: (bitmap.wpx * MM_PER_INCH) / 200,
      hmm: (bitmap.hpx * MM_PER_INCH) / 200
    }
    return [page]
  } finally {
    image.close()
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}
