import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { useDocStore } from '../../stores/docStore'

export interface BandRect {
  x1: number
  y1: number
  x2: number
  y2: number
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/** 空白区域左/右键框选 Hook（支持滚动锚点追踪、rAF 节流、失焦复位、卸载清理与滚动条点击过滤） */
export function useRubberBand(
  swapMode: boolean,
  cardEls: MutableRefObject<Map<string, HTMLElement>>,
  containerRef: MutableRefObject<HTMLDivElement | null>
) {
  const [band, setBand] = useState<BandRect | null>(null)
  const bandState = useRef<{
    button: number
    startContentX: number
    startContentY: number
    lastClientX: number
    lastClientY: number
    baseIds: string[]
    active: boolean
  } | null>(null)
  const bandWasActive = useRef(false)
  const activeCleanup = useRef<(() => void) | null>(null)

  useEffect(() => () => activeCleanup.current?.(), [])

  const onCanvasMouseDown = (e: React.MouseEvent): void => {
    const pages = useDocStore.getState().pages
    if (pages.length === 0 || swapMode) return
    if (e.button !== 0 && e.button !== 2) return
    const t = e.target as HTMLElement
    if (t.closest('.page-card')) return
    if (e.target !== e.currentTarget && !t.closest('.page-grid')) return

    const container = containerRef.current
    if (!container) return
    const cRect = container.getBoundingClientRect()
    // 忽略点击在原生滚动条轨道/滑块上的事件，防止清空选区或卡死框选
    if (e.clientX - cRect.left >= container.clientWidth || e.clientY - cRect.top >= container.clientHeight) {
      return
    }

    activeCleanup.current?.()
    const currentSelected = useDocStore.getState().selectedIds
    bandState.current = {
      button: e.button,
      startContentX: e.clientX - cRect.left + container.scrollLeft,
      startContentY: e.clientY - cRect.top + container.scrollTop,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      baseIds: e.ctrlKey || e.metaKey ? [...currentSelected] : [],
      active: false
    }

    let rafId: number | null = null

    const updateSelection = (): void => {
      rafId = null
      const bs = bandState.current
      if (!bs) return
      const curRect = container.getBoundingClientRect()
      const startX = curRect.left + bs.startContentX - container.scrollLeft
      const startY = curRect.top + bs.startContentY - container.scrollTop
      const curX = bs.lastClientX
      const curY = bs.lastClientY

      if (!bs.active && Math.abs(curX - startX) < 4 && Math.abs(curY - startY) < 4) return
      bs.active = true
      bandWasActive.current = true
      setBand({ x1: startX, y1: startY, x2: curX, y2: curY })

      const left = Math.min(startX, curX)
      const top = Math.min(startY, curY)
      const right = Math.max(startX, curX)
      const bottom = Math.max(startY, curY)

      const livePages = useDocStore.getState().pages
      const hits: string[] = []
      for (const p of livePages) {
        const el = cardEls.current.get(p.id)
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (r.left < right && r.right > left && r.top < bottom && r.bottom > top) {
          hits.push(p.id)
        }
      }
      const nextIds = Array.from(new Set([...bs.baseIds, ...hits]))
      if (!sameStringArray(useDocStore.getState().selectedIds, nextIds)) {
        useDocStore.setState({ selectedIds: nextIds })
      }
    }

    const scheduleUpdate = (): void => {
      if (rafId === null) rafId = window.requestAnimationFrame(updateSelection)
    }

    const cleanup = (): void => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('blur', up)
      container.removeEventListener('scroll', scheduleUpdate)
      activeCleanup.current = null
    }

    const up = (): void => {
      cleanup()
      const bs = bandState.current
      bandState.current = null
      setBand(null)
      if (bs && !bs.active && bs.button === 0) useDocStore.getState().clearSelection()
      if (bs?.active && bs.button === 2) {
        window.setTimeout(() => {
          bandWasActive.current = false
        }, 200)
      } else {
        bandWasActive.current = false
      }
    }

    const move = (ev: MouseEvent): void => {
      const bs = bandState.current
      if (!bs) return
      // 在窗口外松开鼠标返回时，buttons 为 0 立即结束框选避免粘滞
      if (ev.buttons === 0) {
        up()
        return
      }
      bs.lastClientX = ev.clientX
      bs.lastClientY = ev.clientY
      scheduleUpdate()
    }

    activeCleanup.current = cleanup
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('blur', up)
    container.addEventListener('scroll', scheduleUpdate, { passive: true })
  }

  const onCanvasContextMenuCapture = (e: React.MouseEvent): void => {
    if (bandWasActive.current) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return { band, onCanvasMouseDown, onCanvasContextMenuCapture }
}
