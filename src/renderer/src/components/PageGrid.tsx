import { useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Icon } from './Icons'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'
import type { PageItem } from '../types'

interface CtxState {
  x: number
  y: number
}

const SUPPORT_EXT = /\.(pdf|docx|png|jpe?g|webp)$/i

interface SlotPos {
  left: number
  top: number
}

function PageCard({
  page,
  index,
  sourceName,
  selected,
  swapFirst,
  dropPos,
  swapMode,
  cardStyle,
  cardRef,
  onClick,
  onDoubleClick,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: {
  page: PageItem
  index: number
  sourceName?: string
  selected: boolean
  swapFirst: boolean
  dropPos: 'before' | 'after' | null
  swapMode: boolean
  /** 拖拽让位动画的位移样式 */
  cardStyle?: CSSProperties
  cardRef?: (el: HTMLElement | null) => void
  onClick: (e: React.MouseEvent) => void
  onDoubleClick: () => void
  onContextMenu: (e: React.MouseEvent) => void
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  onDragEnd: () => void
}) {
  return (
    <div
      ref={cardRef as React.Ref<HTMLDivElement>}
      className={[
        'page-card',
        selected ? 'selected' : '',
        swapFirst ? 'swap-first' : '',
        dropPos === 'before' ? 'drop-before' : '',
        dropPos === 'after' ? 'drop-after' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={cardStyle}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      title={`第 ${index + 1} 页${sourceName ? ` · ${sourceName}` : ''}（双击预览）`}
    >
      <div className="thumb-wrap">
        <img src={page.url} alt={`第 ${index + 1} 页`} loading="lazy" draggable={false} />
        <span className="badge-num">{index + 1}</span>
        {page.rotation !== 0 && (
          <span className="badge-rot" title={`已旋转 ${page.rotation}°`}>
            <Icon name="rotateCw" size={11} />
          </span>
        )}
        {sourceName && <span className="badge-src">{sourceName}</span>}
        {swapFirst && (
          <span className="swap-mark">
            <Icon name="swap" size={26} />
          </span>
        )}
      </div>
      <div className="cap">
        <span>第 {index + 1} 页</span>
        <span>源 {page.sourcePage}</span>
      </div>
    </div>
  )
}

export function PageGrid() {
  const pages = useDocStore((s) => s.pages)
  const sources = useDocStore((s) => s.sources)
  const selectedIds = useDocStore((s) => s.selectedIds)
  const swapMode = useDocStore((s) => s.swapMode)
  const swapFirstId = useDocStore((s) => s.swapFirstId)
  const dropTarget = useDocStore((s) => s.dropTarget)
  const select = useDocStore((s) => s.select)
  const selectAll = useDocStore((s) => s.selectAll)
  const clearSelection = useDocStore((s) => s.clearSelection)
  const handleSwapClick = useDocStore((s) => s.handleSwapClick)
  const exitSwapMode = useDocStore((s) => s.exitSwapMode)
  const reorder = useDocStore((s) => s.reorder)
  const rotate = useDocStore((s) => s.rotate)
  const removePages = useDocStore((s) => s.removePages)
  const movePage = useDocStore((s) => s.movePage)
  const moveToEdge = useDocStore((s) => s.moveToEdge)
  const insertAfter = useDocStore((s) => s.insertAfter)
  const replacePage = useDocStore((s) => s.replacePage)
  const importDroppedFiles = useDocStore((s) => s.importDroppedFiles)
  const viewZoom = useUiStore((s) => s.viewZoom)
  const setViewZoom = useUiStore((s) => s.setViewZoom)
  const setPreviewPage = useUiStore((s) => s.setPreviewPage)

  const [dragId, setDragId] = useState<string | null>(null)
  const [ctx, setCtx] = useState<CtxState | null>(null)
  const [fileDrag, setFileDrag] = useState(false)
  /** 框选矩形（视口坐标） */
  const [band, setBand] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const insertInput = useRef<HTMLInputElement>(null)
  const ctxPageId = useRef<string | null>(null)
  /** 拖拽开始时记录每个槽位的实际位置，用于让位动画的位移计算 */
  const slotCache = useRef<SlotPos[]>([])
  const cardEls = useRef(new Map<string, HTMLElement>())
  const bandState = useRef<{ button: number; startX: number; startY: number; baseIds: string[]; active: boolean } | null>(null)
  const bandWasActive = useRef(false)

  const sourceNameMap = new Map(sources.map((s) => [s.id, s.name]))
  const selectedSet = new Set(selectedIds)

  /**
   * 拖拽预演布局：把 dragId 移动到 dropTarget 位置后的页面顺序。
   * 其他卡片按新旧槽位差值做平移过渡，形成"自动让开"的动画。
   */
  const previewOrder = useMemo<PageItem[] | null>(() => {
    if (!dragId || !dropTarget) return null
    const from = pages.findIndex((p) => p.id === dragId)
    const targetIdx = pages.findIndex((p) => p.id === dropTarget.id)
    if (from === -1 || targetIdx === -1) return null
    let insertAt = dropTarget.pos === 'before' ? targetIdx : targetIdx + 1
    const arr = [...pages]
    const [moved] = arr.splice(from, 1)
    if (from < insertAt) insertAt -= 1
    arr.splice(insertAt, 0, moved)
    return arr
  }, [pages, dragId, dropTarget])

  const previewIndex = useMemo(
    () => (previewOrder ? new Map(previewOrder.map((p, i) => [p.id, i] as const)) : null),
    [previewOrder]
  )

  const cardStyleFor = (page: PageItem, index: number): CSSProperties => {
    if (!dragId) return {}
    if (page.id === dragId) return { opacity: 0.25 }
    if (!previewIndex || slotCache.current.length === 0) return {}
    const ni = previewIndex.get(page.id)
    if (ni === undefined || ni === index) return {}
    const from = slotCache.current[index]
    const to = slotCache.current[ni]
    if (!from || !to) return {}
    return { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)` }
  }

  const closeCtx = (): void => setCtx(null)

  /** 空白处按下左/右键拖动 = 框选；左键原地点击 = 清空选择 */
  const onCanvasMouseDown = (e: React.MouseEvent): void => {
    if (pages.length === 0 || swapMode) return
    if (e.button !== 0 && e.button !== 2) return
    const t = e.target as HTMLElement
    if (t.closest('.page-card')) return
    if (e.target !== e.currentTarget && !t.closest('.page-grid')) return

    bandState.current = {
      button: e.button,
      startX: e.clientX,
      startY: e.clientY,
      baseIds: e.ctrlKey ? [...selectedIds] : [],
      active: false
    }

    const move = (ev: MouseEvent): void => {
      const bs = bandState.current
      if (!bs) return
      if (!bs.active && Math.abs(ev.clientX - bs.startX) < 4 && Math.abs(ev.clientY - bs.startY) < 4) return
      bs.active = true
      bandWasActive.current = true
      setBand({ x1: bs.startX, y1: bs.startY, x2: ev.clientX, y2: ev.clientY })
      const left = Math.min(bs.startX, ev.clientX)
      const top = Math.min(bs.startY, ev.clientY)
      const right = Math.max(bs.startX, ev.clientX)
      const bottom = Math.max(bs.startY, ev.clientY)
      const hits = pages
        .filter((p) => {
          const el = cardEls.current.get(p.id)
          if (!el) return false
          const r = el.getBoundingClientRect()
          return r.left < right && r.right > left && r.top < bottom && r.bottom > top
        })
        .map((p) => p.id)
      useDocStore.setState({ selectedIds: Array.from(new Set([...bs.baseIds, ...hits])) })
    }
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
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
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  /** 右键框选结束后抑制误触发的上下文菜单 */
  const onCanvasContextMenu = (e: React.MouseEvent): void => {
    if (bandWasActive.current) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const onFileDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setFileDrag(false)
    if (dragId) return
    const files = Array.from(e.dataTransfer.files).filter((f) => SUPPORT_EXT.test(f.name))
    if (files.length > 0) void importDroppedFiles(files)
  }

  const onCtxAction = (action: string): void => {
    const pageId = ctxPageId.current
    closeCtx()
    if (!pageId) return
    switch (action) {
      case 'preview':
        setPreviewPage(pageId)
        break
      case 'rotate-cw':
        rotate([pageId], 1)
        break
      case 'rotate-ccw':
        rotate([pageId], -1)
        break
      case 'front':
        moveToEdge(pageId, 'start')
        break
      case 'end':
        moveToEdge(pageId, 'end')
        break
      case 'up':
        movePage(pageId, -1)
        break
      case 'down':
        movePage(pageId, 1)
        break
      case 'insert':
        insertInput.current?.click()
        break
      case 'replace':
        replaceInput.current?.click()
        break
      case 'delete':
        removePages([pageId])
        break
    }
  }

  const onInsertChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length > 0) void insertAfter(ctxPageId.current ?? selectedIds[selectedIds.length - 1] ?? null, files)
  }
  const onReplaceChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const pageId = ctxPageId.current ?? selectedIds[0]
    if (file && pageId) void replacePage(pageId, file)
  }

  return (
    <div className="canvas">
      <div className="canvas-head">
        <span className="title">页面 · {pages.length}</span>
        {swapMode && <span style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600 }}>交换模式：点选两页互换</span>}
        <div className="spacer" />
        {pages.length > 0 && (
          <>
            <button className="tbtn" style={{ height: 28 }} onClick={selectAll}>
              全选
            </button>
            {selectedIds.length > 0 && (
              <button className="tbtn" style={{ height: 28 }} onClick={clearSelection}>
                取消选择（{selectedIds.length}）
              </button>
            )}
            <div className="sep" />
            <button className="tbtn icon-only" style={{ height: 28 }} onClick={() => setViewZoom(viewZoom - 15)} title="缩小">
              <Icon name="zoomOut" size={14} />
            </button>
            <input
              type="range"
              min={40}
              max={220}
              value={viewZoom}
              onChange={(e) => setViewZoom(Number(e.target.value))}
              style={{ width: 90 }}
              title={`视图缩放 ${viewZoom}%`}
            />
            <button className="tbtn icon-only" style={{ height: 28 }} onClick={() => setViewZoom(viewZoom + 15)} title="放大">
              <Icon name="zoomIn" size={14} />
            </button>
          </>
        )}
      </div>

      <div
        className={`canvas-body ${fileDrag ? 'dragover' : ''}`}
        onMouseDown={onCanvasMouseDown}
        onContextMenu={onCanvasContextMenu}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault()
            setFileDrag(true)
          }
        }}
        onDragLeave={(e) => {
          if (e.target === e.currentTarget) setFileDrag(false)
        }}
        onDrop={onFileDrop}
      >
        {pages.length === 0 ? (
          <div className="empty-state">
            <div className="drop-ring">
              <Icon name="print" size={44} />
            </div>
            <h2>拖入文件，开始打印</h2>
            <p>支持 PDF / Word / 图片，可多文件合并；或点击右上角「导入」</p>
            <div className="feat">
              <span>双面向导</span>
              <span>小册子打印</span>
              <span>书页打印</span>
              <span>试卷打印</span>
            </div>
          </div>
        ) : (
          <div className="page-grid" style={{ ['--thumb-w' as never]: `${158 * (viewZoom / 100)}px` }}>
            {pages.map((page, index) => (
              <PageCard
                key={page.id}
                page={page}
                index={index}
                sourceName={pages.length > 1 ? sourceNameMap.get(page.sourceId) : undefined}
                selected={selectedSet.has(page.id)}
                swapFirst={swapFirstId === page.id}
                dropPos={dropTarget?.id === page.id ? dropTarget.pos : null}
                swapMode={swapMode}
                cardStyle={cardStyleFor(page, index)}
                cardRef={(el) => {
                  if (el) cardEls.current.set(page.id, el)
                  else cardEls.current.delete(page.id)
                }}
                onClick={(e) => {
                  if (swapMode) handleSwapClick(page.id)
                  else select(page.id, { ctrl: e.ctrlKey, shift: e.shiftKey, toggle: !e.ctrlKey && !e.shiftKey })
                }}
                onDoubleClick={() => !swapMode && setPreviewPage(page.id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (!selectedSet.has(page.id) && !swapMode) select(page.id, {})
                  ctxPageId.current = page.id
                  setCtx({ x: e.clientX, y: e.clientY })
                }}
                onDragStart={() => {
                  slotCache.current = pages.map((p) => {
                    const el = cardEls.current.get(p.id)
                    return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }
                  })
                  setDragId(page.id)
                }}
                onDragOver={(e) => {
                  if (!dragId || dragId === page.id) return
                  e.preventDefault()
                  const rect = e.currentTarget.getBoundingClientRect()
                  const pos = e.clientX - rect.left < rect.width / 2 ? 'before' : 'after'
                  if (!dropTarget || dropTarget.id !== page.id || dropTarget.pos !== pos) {
                    useDocStore.setState({ dropTarget: { id: page.id, pos } })
                  }
                }}
                onDrop={() => {
                  if (dragId && dropTarget) reorder(dragId, dropTarget.id, dropTarget.pos)
                  setDragId(null)
                }}
                onDragEnd={() => {
                  setDragId(null)
                  useDocStore.setState({ dropTarget: null })
                }}
              />
            ))}
          </div>
        )}
      </div>

      {band && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(band.x1, band.x2),
            top: Math.min(band.y1, band.y2),
            width: Math.abs(band.x2 - band.x1),
            height: Math.abs(band.y2 - band.y1),
            border: '1px solid var(--text-2)',
            background: 'rgba(127, 127, 127, 0.14)',
            borderRadius: 3,
            pointerEvents: 'none',
            zIndex: 90
          }}
        />
      )}

      {ctx && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 310 }}
            onClick={closeCtx}
            onContextMenu={(e) => {
              e.preventDefault()
              closeCtx()
            }}
          />
          <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y, zIndex: 320 }}>
            <button onClick={() => onCtxAction('preview')}>
              <Icon name="eye" size={14} /> 打开预览
            </button>
            <button onClick={() => onCtxAction('rotate-cw')}>
              <Icon name="rotateCw" size={14} /> 顺时针旋转 90°
            </button>
            <button onClick={() => onCtxAction('rotate-ccw')}>
              <Icon name="rotateCcw" size={14} /> 逆时针旋转 90°
            </button>
            <div className="ctx-sep" />
            <button onClick={() => onCtxAction('up')}>
              上移一格 <span className="kbd">↑</span>
            </button>
            <button onClick={() => onCtxAction('down')}>
              下移一格 <span className="kbd">↓</span>
            </button>
            <button onClick={() => onCtxAction('front')}>移到最前</button>
            <button onClick={() => onCtxAction('end')}>移到最后</button>
            <div className="ctx-sep" />
            <button onClick={() => onCtxAction('insert')}>
              <Icon name="insert" size={14} /> 在此后插入文件…
            </button>
            <button onClick={() => onCtxAction('replace')}>
              <Icon name="replace" size={14} /> 替换此页…
            </button>
            <div className="ctx-sep" />
            <button className="danger" onClick={() => onCtxAction('delete')}>
              <Icon name="trash" size={14} /> 删除此页
            </button>
          </div>
        </>
      )}

      <input ref={insertInput} type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" multiple style={{ display: 'none' }} onChange={onInsertChange} />
      <input ref={replaceInput} type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" style={{ display: 'none' }} onChange={onReplaceChange} />
    </div>
  )
}
