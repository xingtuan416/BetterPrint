/** 位图栅格化公共工具 */

export const MM_PER_INCH = 25.4
/** 页面位图目标长边（px），约 A4 @200DPI */
export const TARGET_LONG_EDGE = 2200

export interface BitmapResult {
  url: string
  wpx: number
  hpx: number
}

/** 将 canvas 导出为 JPEG Blob URL（打印用位图） */
export function canvasToBitmap(canvas: HTMLCanvasElement, quality = 0.92): Promise<BitmapResult> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('位图导出失败'))
          return
        }
        resolve({ url: URL.createObjectURL(blob), wpx: canvas.width, hpx: canvas.height })
      },
      'image/jpeg',
      quality
    )
  })
}

/** 创建指定尺寸的白色画布（PDF/Word 页面透明底转白底） */
export function createWhiteCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(w))
  canvas.height = Math.max(1, Math.ceil(h))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

/** 按目标长边计算缩放系数（超大 CAD 图纸或超长 .docx 允许降采样至 0.1 以上防止画布 OOM，小页面上限 4x） */
export function scaleForTarget(longEdge: number): number {
  if (!Number.isFinite(longEdge) || longEdge <= 0) return 1
  const ratio = TARGET_LONG_EDGE / longEdge
  return Math.min(4, Math.max(0.1, ratio))
}
