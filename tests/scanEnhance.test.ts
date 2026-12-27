import { describe, expect, it } from 'vitest'
import { enhanceScanPixels } from '../src/renderer/src/engine/scanEnhance'

/** 创建模拟的「带灰暗阴影纸底 + 深色文字 + 红色印章」测试图 */
function makeSyntheticScan(w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      // 模拟书脊阴影：左侧纸面较暗(175)，右侧较亮(228)
      const paper = Math.round(175 + (x / Math.max(1, w - 1)) * 53)
      let r = paper
      let g = paper - 4
      let b = paper - 10

      // 左侧文字笔画（在阴影区里）
      if (x >= 10 && x <= 14 && y >= 15 && y <= 45) {
        r = 55
        g = 55
        b = 58
      }
      // 右侧红色批注印章
      if (x >= 44 && x <= 52 && y >= 22 && y <= 34) {
        r = 205
        g = 42
        b = 38
      }

      data[idx] = r
      data[idx + 1] = g
      data[idx + 2] = b
      data[idx + 3] = 255
    }
  }
  return data
}

const pixelAt = (buf: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4
  return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]] as const
}

describe('scanEnhance engine', () => {
  it('returns identical pixels for original preset', () => {
    const src = makeSyntheticScan(64, 64)
    const out = enhanceScanPixels(src, 64, 64, 'original', 60)
    expect(out).toEqual(src)
  })

  it('whitens shadowed gray paper while preserving dark text and red stamp in color-doc mode', () => {
    const w = 64
    const h = 64
    const src = makeSyntheticScan(w, h)
    const out = enhanceScanPixels(src, w, h, 'color-doc', 65)

    // 左侧原阴影纸面应被显著漂白接近纯白
    const [lr, lg, lb] = pixelAt(out, w, 4, 4)
    expect(lr).toBeGreaterThanOrEqual(245)
    expect(lg).toBeGreaterThanOrEqual(245)
    expect(lb).toBeGreaterThanOrEqual(245)

    // 阴影区文字笔画仍保持深色高对比
    const [tr, tg, tb] = pixelAt(out, w, 12, 30)
    expect(Math.max(tr, tg, tb)).toBeLessThan(110)

    // 红色批注保持明显红色色相（R 远大于 G/B）
    const [sr, sg, sb] = pixelAt(out, w, 48, 28)
    expect(sr - sg).toBeGreaterThan(100)
    expect(sr - sb).toBeGreaterThan(100)
  })

  it('converts unevenly lit scan to crisp white background and dark neutral text in bw-doc mode', () => {
    const w = 64
    const h = 64
    const src = makeSyntheticScan(w, h)
    const out = enhanceScanPixels(src, w, h, 'bw-doc', 60)

    // 左右纸底均转为纯白
    const [lr, lg, lb] = pixelAt(out, w, 4, 4)
    const [rr, rg, rb] = pixelAt(out, w, 60, 60)
    expect([lr, lg, lb]).toEqual([255, 255, 255])
    expect([rr, rg, rb]).toEqual([255, 255, 255])

    // 阴影区文字保持锐利纯黑灰（R===G===B 且很暗）
    const [tr, tg, tb] = pixelAt(out, w, 12, 30)
    expect(tr).toBe(tg)
    expect(tg).toBe(tb)
    expect(tr).toBeLessThan(40)
  })
})
