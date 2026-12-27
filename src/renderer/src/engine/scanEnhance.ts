import type { ScanEnhancePreset } from '../../../shared/ipc'

const COARSE_MAX_SIDE = 160

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)))
  return u * u * (3 - 2 * u)
}

/** 1D 滑动最大值滤波（近似局部形态学闭运算，自动抹除文字笔画仅保留纸张底色亮度） */
function dilate1D(src: Float32Array, dst: Float32Array, w: number, h: number, radius: number, horizontal: boolean): void {
  if (horizontal) {
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        let best = 0
        const x0 = Math.max(0, x - radius)
        const x1 = Math.min(w - 1, x + radius)
        for (let k = x0; k <= x1; k++) {
          const val = src[row + k]
          if (val > best) best = val
        }
        dst[row + x] = best
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let best = 0
        const y0 = Math.max(0, y - radius)
        const y1 = Math.min(h - 1, y + radius)
        for (let k = y0; k <= y1; k++) {
          const val = src[k * w + x]
          if (val > best) best = val
        }
        dst[y * w + x] = best
      }
    }
  }
}

/** 1D 分离均值平滑（平滑光照梯度，避免块状过渡） */
function boxBlur1D(src: Float32Array, dst: Float32Array, w: number, h: number, radius: number, horizontal: boolean): void {
  if (horizontal) {
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        let sum = 0
        const x0 = Math.max(0, x - radius)
        const x1 = Math.min(w - 1, x + radius)
        for (let k = x0; k <= x1; k++) sum += src[row + k]
        dst[row + x] = sum / (x1 - x0 + 1)
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let sum = 0
        const y0 = Math.max(0, y - radius)
        const y1 = Math.min(h - 1, y + radius)
        for (let k = y0; k <= y1; k++) sum += src[k * w + x]
        dst[y * w + x] = sum / (y1 - y0 + 1)
      }
    }
  }
}

/** 在降采样网格上估计局部纸张光照背景图（能自适应书脊阴影与光照不均） */
function estimateLocalBackground(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { bg: Float32Array; gw: number; gh: number } {
  const scale = Math.min(1, COARSE_MAX_SIDE / Math.max(width, height))
  const gw = Math.max(1, Math.round(width * scale))
  const gh = Math.max(1, Math.round(height * scale))
  const coarse = new Float32Array(gw * gh)

  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.floor((gy * height) / gh)
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / gh))
    for (let gx = 0; gx < gw; gx++) {
      const x0 = Math.floor((gx * width) / gw)
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / gw))
      let maxLuma = 0
      for (let y = y0; y < y1; y++) {
        const row = y * width * 4
        for (let x = x0; x < x1; x++) {
          const idx = row + x * 4
          const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]
          if (luma > maxLuma) maxLuma = luma
        }
      }
      coarse[gy * gw + gx] = maxLuma
    }
  }

  const tmp = new Float32Array(gw * gh)
  const out = new Float32Array(gw * gh)
  const dilateR = Math.max(1, Math.round(Math.min(gw, gh) * 0.035))
  const blurR = Math.max(1, Math.round(Math.min(gw, gh) * 0.045))

  dilate1D(coarse, tmp, gw, gh, dilateR, true)
  dilate1D(tmp, out, gw, gh, dilateR, false)
  boxBlur1D(out, tmp, gw, gh, blurR, true)
  boxBlur1D(tmp, out, gw, gh, blurR, false)

  return { bg: out, gw, gh }
}

/** 双线性采样局部纸张背景亮度 */
function sampleBg(bg: Float32Array, gw: number, gh: number, u: number, v: number): number {
  const fx = Math.max(0, Math.min(gw - 1, u * (gw - 1)))
  const fy = Math.max(0, Math.min(gh - 1, v * (gh - 1)))
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const x1 = Math.min(gw - 1, x0 + 1)
  const y1 = Math.min(gh - 1, y0 + 1)
  const tx = fx - x0
  const ty = fy - y0

  const v00 = bg[y0 * gw + x0]
  const v10 = bg[y0 * gw + x1]
  const v01 = bg[y1 * gw + x0]
  const v11 = bg[y1 * gw + x1]
  const top = v00 + (v10 - v00) * tx
  const bot = v01 + (v11 - v01) * tx
  return top + (bot - top) * ty
}

/**
 * 扫描件画质增强纯像素引擎：
 * - original: 保持原图不变
 * - color-doc: 自适应去阴影漂白纸底 + 平滑过渡（消除亮暗/色度断层）+ 保留红章彩图
 * - bw-doc: 局部光照归一化 + 平滑抗锯齿黑白文档化
 */
export function enhanceScanPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preset: ScanEnhancePreset,
  strength = 55
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length)
  if (preset === 'original' || width <= 0 || height <= 0) {
    out.set(rgba)
    return out
  }

  const t = Math.max(0, Math.min(1, strength / 100))
  const { bg, gw, gh } = estimateLocalBackground(rgba, width, height)
  const invW = width > 1 ? 1 / (width - 1) : 0
  const invH = height > 1 ? 1 / (height - 1) : 0

  if (preset === 'bw-doc') {
    const whiteCut = 0.9 - t * 0.16
    const band = 0.28 - t * 0.1
    const blackCut = Math.max(0.32, whiteCut - band)
    const invSpan = 1 / Math.max(0.05, whiteCut - blackCut)

    for (let y = 0; y < height; y++) {
      const v = y * invH
      const row = y * width * 4
      for (let x = 0; x < width; x++) {
        const idx = row + x * 4
        const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]
        const localBg = Math.max(75, sampleBg(bg, gw, gh, x * invW, v))
        const rel = luma / localBg
        const u = Math.max(0, Math.min(1, (rel - blackCut) * invSpan))
        const smooth = u * u * (3 - 2 * u)
        const gray = Math.round(16 + smooth * 239)
        out[idx] = gray
        out[idx + 1] = gray
        out[idx + 2] = gray
        out[idx + 3] = rgba[idx + 3]
      }
    }
    return out
  }

  // color-doc: 使用连续平滑权重融合漂白分支与对比增强分支，避免 luma=whiteFloor / chroma=34 处色阶断层
  const whiteFloor = 236 - t * 42
  const darkBoost = 0.12 + t * 0.2
  const satBoost = 1.08 + t * 0.12

  for (let y = 0; y < height; y++) {
    const v = y * invH
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      const idx = row + x * 4
      const localBg = Math.max(88, sampleBg(bg, gw, gh, x * invW, v))
      const rawScale = 255 / localBg
      const gain = 1 + (rawScale - 1) * (0.6 + 0.4 * t)

      const r0 = clamp255(rgba[idx] * gain)
      const g0 = clamp255(rgba[idx + 1] * gain)
      const b0 = clamp255(rgba[idx + 2] * gain)

      const maxC = Math.max(r0, g0, b0)
      const minC = Math.min(r0, g0, b0)
      const chroma = maxC - minC
      const luma = 0.299 * r0 + 0.587 * g0 + 0.114 * b0

      // 纸底漂白权重（随亮度升高平滑趋近 1，随饱和度升高平滑衰减到 0）
      const lumaPaper = smoothstep(whiteFloor - 18, Math.min(255, whiteFloor + 24), luma)
      const lowChroma = 1 - smoothstep(16, 42, chroma)
      const paperWeight = lumaPaper * lowChroma

      // 漂白分支
      const bleachAmt = Math.min(1, paperWeight * 1.35)
      const rb = r0 + (255 - r0) * bleachAmt
      const gb = g0 + (255 - g0) * bleachAmt
      const bb = b0 + (255 - b0) * bleachAmt

      // 文字与彩图加深分支
      const norm = luma / 255
      const targetLuma = Math.pow(norm, 1 + darkBoost) * 255
      const lumaFactor = luma > 1 ? targetLuma / luma : 1
      let rd = r0 * lumaFactor
      let gd = g0 * lumaFactor
      let bd = b0 * lumaFactor
      const satWeight = smoothstep(10, 28, chroma)
      if (satWeight > 0) {
        const mid = 0.299 * rd + 0.587 * gd + 0.114 * bd
        const effSat = 1 + (satBoost - 1) * satWeight
        rd = mid + (rd - mid) * effSat
        gd = mid + (gd - mid) * effSat
        bd = mid + (bd - mid) * effSat
      }

      const r = rd + (rb - rd) * paperWeight
      const g = gd + (gb - gd) * paperWeight
      const b = bd + (bb - bd) * paperWeight

      out[idx] = Math.round(clamp255(r))
      out[idx + 1] = Math.round(clamp255(g))
      out[idx + 2] = Math.round(clamp255(b))
      out[idx + 3] = rgba[idx + 3]
    }
  }

  return out
}

interface EnhanceWorkerResponse {
  id: number
  ok: boolean
  buffer?: ArrayBuffer
  error?: string
}

let enhanceWorker: Worker | null = null
let workerDisabled = false
let workerSeq = 1
const pendingJobs = new Map<
  number,
  { resolve: (data: Uint8ClampedArray) => void; reject: (err: Error) => void }
>()

function failAllPending(reason: string): void {
  for (const [, job] of pendingJobs) {
    job.reject(new Error(reason))
  }
  pendingJobs.clear()
}

/** 主动销毁空闲增强 Worker（在 ScanModal 关闭时调用，释放独立线程与堆内存） */
export function disposeEnhanceWorker(): void {
  if (!enhanceWorker) return
  const w = enhanceWorker
  enhanceWorker = null
  failAllPending('WORKER_DISPOSED')
  w.terminate()
}

function getEnhanceWorker(): Worker | null {
  if (workerDisabled || typeof Worker === 'undefined') return null
  if (enhanceWorker) return enhanceWorker
  try {
    const w = new Worker(new URL('./scanEnhanceWorker.ts', import.meta.url), { type: 'module' })
    w.addEventListener('message', (e: MessageEvent<EnhanceWorkerResponse>) => {
      const msg = e.data
      const job = pendingJobs.get(msg.id)
      if (!job) return
      pendingJobs.delete(msg.id)
      if (msg.ok && msg.buffer) job.resolve(new Uint8ClampedArray(msg.buffer))
      else job.reject(new Error(msg.error || '扫描画质增强计算失败'))
    })
    const onWorkerFailure = (): void => {
      workerDisabled = true
      if (enhanceWorker === w) enhanceWorker = null
      failAllPending('WORKER_UNAVAILABLE')
      w.terminate()
    }
    w.addEventListener('error', onWorkerFailure)
    w.addEventListener('messageerror', onWorkerFailure)
    enhanceWorker = w
    return w
  } catch {
    workerDisabled = true
    return null
  }
}

async function enhanceScanPixelsAsync(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preset: ScanEnhancePreset,
  strength: number
): Promise<Uint8ClampedArray> {
  const worker = getEnhanceWorker()
  if (!worker) return enhanceScanPixels(rgba, width, height, preset, strength)

  const id = workerSeq++
  const copy = new Uint8ClampedArray(rgba)
  try {
    return await new Promise<Uint8ClampedArray>((resolve, reject) => {
      pendingJobs.set(id, { resolve, reject })
      try {
        worker.postMessage({ id, buffer: copy.buffer, width, height, preset, strength }, [copy.buffer])
      } catch (postErr) {
        pendingJobs.delete(id)
        reject(postErr instanceof Error ? postErr : new Error(String(postErr)))
      }
    })
  } catch (err) {
    if ((err as Error).message === 'WORKER_UNAVAILABLE') {
      return enhanceScanPixels(rgba, width, height, preset, strength)
    }
    throw err
  }
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.addEventListener('load', () => resolve(img), { once: true })
    img.addEventListener('error', () => reject(new Error('扫描图像解码失败')), { once: true })
    img.src = url
  })
}

export interface EnhancedImageResult {
  url: string
  blob: Blob
  wpx: number
  hpx: number
}

/** 将源扫描图像按画质预设在 Web Worker 中异步渲染为新的 Blob URL，不阻塞界面交互 */
export async function renderEnhancedImage(
  sourceUrl: string,
  preset: ScanEnhancePreset,
  strength = 55,
  maxSide = 2200
): Promise<EnhancedImageResult> {
  const img = await loadImg(sourceUrl)
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const wpx = Math.max(1, Math.round(img.naturalWidth * scale))
  const hpx = Math.max(1, Math.round(img.naturalHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = wpx
  canvas.height = hpx
  const ctx = canvas.getContext('2d', { willReadFrequently: preset !== 'original' })!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, wpx, hpx)
  ctx.drawImage(img, 0, 0, wpx, hpx)

  try {
    if (preset !== 'original') {
      const imgData = ctx.getImageData(0, 0, wpx, hpx)
      const enhanced = await enhanceScanPixelsAsync(imgData.data, wpx, hpx, preset, strength)
      imgData.data.set(enhanced)
      ctx.putImageData(imgData, 0, 0)
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('扫描图像编码失败'))), 'image/jpeg', 0.93)
    )
    return { url: URL.createObjectURL(blob), blob, wpx, hpx }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
