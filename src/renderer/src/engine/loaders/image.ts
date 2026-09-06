import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, TARGET_LONG_EDGE } from '../raster'
import { nextId } from './pdf'

/** 图片按 200DPI 折算物理尺寸 */
export async function loadImagePages(data: Uint8Array, name: string): Promise<PageItem[]> {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  const blob = new Blob([data.slice().buffer as ArrayBuffer], { type: mime })

  const sourceId = nextId('src')
  const image = await createImageBitmap(blob)

  // 超长边图片先降采样，控制内存
  const long = Math.max(image.width, image.height)
  const scale = long > TARGET_LONG_EDGE ? TARGET_LONG_EDGE / long : 1
  const canvas = createWhiteCanvas(image.width * scale, image.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()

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
}
