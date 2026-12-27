import type { Orientation, PageItem, PaperSize } from '../types'
import { paperSizeMm } from './layout'

/**
 * 出纸方向校准页：
 * 生成与当前纸张尺寸/方向匹配的校准页（canvas 绘制，约 200DPI），并限制底行最大宽度避开硬件不可打印边距。
 */
export async function makeCalibrationPage(
  n: 1 | 2,
  paper: PaperSize = 'A4',
  orientation: Orientation = 'portrait'
): Promise<PageItem> {
  const { w: wmm, h: hmm } = paperSizeMm(paper, orientation)
  const scale = 200 / 25.4
  const W = Math.round(wmm * scale)
  const H = Math.round(hmm * scale)
  const minSide = Math.min(W, H)
  const maxTextW = Math.round(W * 0.86)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#111111'

  ctx.font = `bold ${Math.round(minSide * 0.054)}px "Microsoft YaHei", "Segoe UI", sans-serif`
  ctx.fillText(`此边朝上 ↑（${paper} ${orientation === 'landscape' ? '横向' : '纵向'}）`, W / 2, Math.round(H * 0.09), maxTextW)

  ctx.font = `bold ${Math.round(minSide * 0.25)}px "Microsoft YaHei", "Segoe UI", sans-serif`
  ctx.fillText(n === 1 ? '①' : '②', W / 2, Math.round(H * 0.52), maxTextW)

  ctx.font = `bold ${Math.round(minSide * 0.066)}px "Microsoft YaHei", "Segoe UI", sans-serif`
  ctx.fillText(`校准页 · 第 ${n} 次打印`, W / 2, Math.round(H * 0.66), maxTextW)

  ctx.font = `${Math.round(minSide * 0.03)}px "Microsoft YaHei", "Segoe UI", sans-serif`
  ctx.fillStyle = '#555555'
  const lineGap = Math.round(minSide * 0.052)
  const baseLineY = Math.round(H * 0.74)
  if (n === 1) {
    ctx.fillText('打完后：按向导提示把纸翻面放回进纸盒', W / 2, baseLineY, maxTextW)
    ctx.fillText('然后点「翻面后印测试第 2 面」', W / 2, baseLineY + lineGap, maxTextW)
  } else {
    ctx.fillText('检查：这一面应打在第 1 次的背面且文字方向正立', W / 2, baseLineY, maxTextW)
    ctx.fillText('若上下颠倒或打到了新的一张纸 → 调整放纸/切换出纸方向重试', W / 2, baseLineY + lineGap, maxTextW)
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new Error('校准页生成失败')

  return {
    id: `cal_${n}_${Date.now().toString(36)}`,
    sourceId: 'calibration',
    sourcePage: 1,
    kind: 'image',
    rotation: 0,
    url: URL.createObjectURL(blob),
    wpx: W,
    hpx: H,
    wmm,
    hmm
  }
}
