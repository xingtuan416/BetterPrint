import type { CSSProperties } from 'react'
import type { PageNumStyle } from '../types'

/** 格式化页码文案 */
export function formatPageNum(style: PageNumStyle, n: number, total: number): string {
  switch (style) {
    case 'fraction':
      return `${n} / ${total}`
    case 'dashed':
      return `- ${n} -`
    default:
      return `${n}`
  }
}

/** 九宫格位置 → CSS 定位（用于打印面页脚/页眉页码） */
export function pageNumStyle(position: string, margin = 6): CSSProperties {
  const base: CSSProperties = { position: 'absolute' }
  const [vertical, horizontal] = position.split('-')
  if (vertical === 'top') base.top = `${margin}mm`
  else base.bottom = `${margin}mm`
  if (horizontal === 'left') base.left = `${margin}mm`
  else if (horizontal === 'right') base.right = `${margin}mm`
  else {
    base.left = '50%'
    base.transform = 'translateX(-50%)'
  }
  return base
}
