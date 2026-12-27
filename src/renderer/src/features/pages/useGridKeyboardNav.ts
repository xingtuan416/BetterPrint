import { useState } from 'react'
import type { MutableRefObject } from 'react'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import type { PageItem } from '../../types'

const NAV_DELTA: Record<string, [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1]
}

/** 页面网格键盘导航 Hook（方向键、Shift 扩展选择、Home/End、Enter 预览） */
export function useGridKeyboardNav(
  pages: PageItem[],
  swapMode: boolean,
  cardEls: MutableRefObject<Map<string, HTMLElement>>,
  select: (pageId: string, opts: { shift?: boolean }) => void,
  setPreviewPage: (id: string | null) => void
) {
  const [activeIdx, setActiveIdx] = useState(0)
  const [gridFocused, setGridFocused] = useState(false)

  const clampedActiveIdx = pages.length > 0 ? Math.min(Math.max(0, activeIdx), pages.length - 1) : 0

  const onGridKeyDown = (e: React.KeyboardEvent): void => {
    // 仅在网格容器自身获焦时响应，避免劫持卡片内快捷按钮的 Enter 键
    if (e.target !== e.currentTarget) return
    if (pages.length === 0 || swapMode) return
    const ui = useUiStore.getState()
    if (ui.previewPageId || ui.printPreviewOpen || ui.scanModalOpen || ui.modeGuideOpen || useDocStore.getState().importing) {
      return
    }

    const cardPos = pages
      .map((p) => cardEls.current.get(p.id))
      .filter((el): el is HTMLElement => !!el)
      .map((el) => ({ left: el.offsetLeft, top: el.offsetTop }))
    if (cardPos.length === 0) return
    const cols = Math.max(1, cardPos.filter((p) => p.top === cardPos[0].top).length)

    let target = -1
    if (e.key in NAV_DELTA) {
      const [dx, dy] = NAV_DELTA[e.key]
      const row = Math.floor(clampedActiveIdx / cols)
      const col = clampedActiveIdx % cols
      const nr = Math.min(Math.max(0, row + dy), Math.floor((pages.length - 1) / cols))
      const ncol = Math.min(Math.max(0, col + dx), cols - 1)
      target = Math.min(pages.length - 1, nr * cols + ncol)
    } else if (e.key === 'Home') {
      target = 0
    } else if (e.key === 'End') {
      target = pages.length - 1
    } else if (e.key === 'Enter') {
      e.preventDefault()
      setPreviewPage(pages[clampedActiveIdx].id)
      return
    } else {
      return
    }

    e.preventDefault()
    setActiveIdx(target)
    select(pages[target].id, { shift: e.shiftKey })
    cardEls.current.get(pages[target].id)?.scrollIntoView({ block: 'nearest' })
  }

  return { activeIdx: clampedActiveIdx, setActiveIdx, gridFocused, setGridFocused, onGridKeyDown }
}
