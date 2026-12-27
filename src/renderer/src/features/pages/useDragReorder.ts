import { useMemo, useRef, useState } from 'react'
import type { CSSProperties, MutableRefObject } from 'react'
import { useDocStore } from '../../stores/docStore'
import type { PageItem } from '../../types'
import { computeReorderedPages, resolveDragIds } from './reorderPages'

interface SlotBox {
  id: string
  left: number
  top: number
  width: number
  height: number
}

/** 生成多选拖拽时的叠放纸张预览图，供原生 dataTransfer.setDragImage 截帧 */
function createMultiDragGhost(thumbUrl: string | undefined, count: number): HTMLDivElement {
  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'

  if (count >= 3) {
    const back2 = document.createElement('div')
    back2.className = 'dg-layer dg-back-2'
    ghost.appendChild(back2)
  }

  const back1 = document.createElement('div')
  back1.className = 'dg-layer dg-back-1'
  ghost.appendChild(back1)

  const front = document.createElement('div')
  front.className = 'dg-layer dg-front'
  if (thumbUrl) {
    const img = document.createElement('img')
    img.src = thumbUrl
    front.appendChild(img)
  }
  ghost.appendChild(front)

  const badge = document.createElement('span')
  badge.className = 'dg-badge'
  badge.textContent = `${count} 页`
  ghost.appendChild(badge)

  document.body.appendChild(ghost)
  return ghost
}

/** 拖拽排序（支持单页与多选成组拖拽）及基于静态槽位网格的稳定命中计算 Hook */
export function useDragReorder(
  pages: PageItem[],
  selectedIds: string[],
  cardEls: MutableRefObject<Map<string, HTMLElement>>,
  containerRef: MutableRefObject<HTMLDivElement | null>
) {
  const dropTarget = useDocStore((s) => s.dropTarget)
  const reorder = useDocStore((s) => s.reorder)
  const [dragIds, setDragIds] = useState<string[]>([])
  const dragIdsRef = useRef<string[]>([])
  const slotCache = useRef<SlotBox[]>([])

  const dragSet = useMemo(() => new Set(dragIds), [dragIds])
  const isDragging = dragIds.length > 0

  const previewOrder = useMemo<PageItem[] | null>(() => {
    if (dragIds.length === 0 || !dropTarget) return null
    return computeReorderedPages(pages, dragIds, dropTarget.id, dropTarget.pos)
  }, [pages, dragIds, dropTarget])

  const previewIndex = useMemo(
    () => (previewOrder ? new Map(previewOrder.map((p, i) => [p.id, i] as const)) : null),
    [previewOrder]
  )

  const cardStyleFor = (page: PageItem, index: number): CSSProperties => {
    if (!isDragging) return {}
    const isBeingDragged = dragSet.has(page.id)
    if (!previewIndex || slotCache.current.length === 0) {
      return {}
    }
    const ni = previewIndex.get(page.id)
    if (ni === undefined || ni === index) {
      return isBeingDragged ? {} : { zIndex: 2 }
    }
    const from = slotCache.current[index]
    const to = slotCache.current[ni]
    if (!from || !to) return {}
    return {
      transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)`,
      zIndex: isBeingDragged ? 1 : 2
    }
  }

  /** 基于拖拽开始时快照的静态网格槽位坐标命中目标，彻底不受 CSS transform 过渡和跨行移位干扰 */
  const resolveTargetFromPointer = (clientX: number, clientY: number): void => {
    const activeIds = dragIdsRef.current
    const container = containerRef.current
    const slots = slotCache.current
    if (activeIds.length === 0 || !container || slots.length === 0) return

    const cRect = container.getBoundingClientRect()
    const px = clientX - cRect.left + container.scrollLeft
    const py = clientY - cRect.top + container.scrollTop

    let best: SlotBox | null = null
    let bestDist = Infinity

    for (const s of slots) {
      if (activeIds.includes(s.id)) continue
      const inside = px >= s.left && px <= s.left + s.width && py >= s.top && py <= s.top + s.height
      if (inside) {
        best = s
        break
      }
      const cx = s.left + s.width / 2
      const cy = s.top + s.height / 2
      const d = (px - cx) * (px - cx) + (py - cy) * (py - cy)
      if (d < bestDist) {
        bestDist = d
        best = s
      }
    }

    if (!best) return
    const pos: 'before' | 'after' = px < best.left + best.width / 2 ? 'before' : 'after'
    const current = useDocStore.getState().dropTarget
    if (!current || current.id !== best.id || current.pos !== pos) {
      useDocStore.setState({ dropTarget: { id: best.id, pos } })
    }
  }

  const startDrag = (e: React.DragEvent, pageId: string): void => {
    const ids = resolveDragIds(pages, selectedIds, pageId)
    if (ids.length === 0) return

    const container = containerRef.current
    const cRect = container?.getBoundingClientRect()
    const scrollLeft = container?.scrollLeft ?? 0
    const scrollTop = container?.scrollTop ?? 0

    slotCache.current = pages.map((p) => {
      const el = cardEls.current.get(p.id)
      if (!el || !cRect) return { id: p.id, left: 0, top: 0, width: 0, height: 0 }
      const r = el.getBoundingClientRect()
      return {
        id: p.id,
        left: r.left - cRect.left + scrollLeft,
        top: r.top - cRect.top + scrollTop,
        width: r.width,
        height: r.height
      }
    })

    dragIdsRef.current = ids
    setDragIds(ids)

    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', ids.join(','))

    if (ids.length > 1 && typeof e.dataTransfer.setDragImage === 'function') {
      const anchorPage = pages.find((p) => p.id === pageId) ?? pages.find((p) => p.id === ids[0])
      const ghost = createMultiDragGhost(anchorPage?.url, ids.length)
      e.dataTransfer.setDragImage(ghost, 42, 52)
      window.requestAnimationFrame(() => ghost.remove())
    }
  }

  const overCard = (e: React.DragEvent, _pageId: string): void => {
    if (dragIdsRef.current.length === 0) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    resolveTargetFromPointer(e.clientX, e.clientY)
  }

  const overGrid = (e: React.DragEvent): void => {
    if (dragIdsRef.current.length === 0) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    resolveTargetFromPointer(e.clientX, e.clientY)
  }

  const dropCard = (e?: React.DragEvent): void => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    const activeIds = dragIdsRef.current
    const target = useDocStore.getState().dropTarget
    if (activeIds.length > 0 && target) {
      reorder(activeIds, target.id, target.pos)
    } else {
      useDocStore.setState({ dropTarget: null })
    }
    dragIdsRef.current = []
    setDragIds([])
  }

  const endDrag = (): void => {
    dragIdsRef.current = []
    setDragIds([])
    useDocStore.setState({ dropTarget: null })
  }

  return {
    dragIds,
    dragSet,
    isDragging,
    dropTarget,
    cardStyleFor,
    startDrag,
    overCard,
    overGrid,
    dropCard,
    endDrag
  }
}
