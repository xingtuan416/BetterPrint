import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FILE_ACCEPT_ATTR, SUPPORTED_EXT_REGEX } from '../../../../shared/formats'
import { Icon } from '../../components/Icons'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import { EmptyDropState } from './EmptyDropState'
import { PageCard } from './PageCard'
import { PageContextMenu, type PageCtxAction } from './PageContextMenu'
import { useDragReorder } from './useDragReorder'
import { useGridKeyboardNav } from './useGridKeyboardNav'
import { useRubberBand } from './useRubberBand'

export function PageGrid() {
  const pages = useDocStore((s) => s.pages)
  const sources = useDocStore((s) => s.sources)
  const selectedIds = useDocStore((s) => s.selectedIds)
  const swapMode = useDocStore((s) => s.swapMode)
  const swapFirstId = useDocStore((s) => s.swapFirstId)
  const select = useDocStore((s) => s.select)
  const selectAll = useDocStore((s) => s.selectAll)
  const clearSelection = useDocStore((s) => s.clearSelection)
  const handleSwapClick = useDocStore((s) => s.handleSwapClick)
  const rotate = useDocStore((s) => s.rotate)
  const removePages = useDocStore((s) => s.removePages)
  const movePage = useDocStore((s) => s.movePage)
  const moveToEdge = useDocStore((s) => s.moveToEdge)
  const insertAfter = useDocStore((s) => s.insertAfter)
  const replacePage = useDocStore((s) => s.replacePage)
  const importPaths = useDocStore((s) => s.importPaths)
  const importDroppedFiles = useDocStore((s) => s.importDroppedFiles)
  const viewZoom = useUiStore((s) => s.viewZoom)
  const setViewZoom = useUiStore((s) => s.setViewZoom)
  const setPreviewPage = useUiStore((s) => s.setPreviewPage)
  const openScanModal = useUiStore((s) => s.openScanModal)

  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null)
  const [fileDrag, setFileDrag] = useState(false)
  const canvasBodyRef = useRef<HTMLDivElement>(null)
  const cardEls = useRef(new Map<string, HTMLElement>())
  const replaceInput = useRef<HTMLInputElement>(null)
  const insertInput = useRef<HTMLInputElement>(null)
  const ctxPageId = useRef<string | null>(null)

  const { dragSet, isDragging, dropTarget, cardStyleFor, startDrag, overCard, overGrid, dropCard, endDrag } =
    useDragReorder(pages, selectedIds, cardEls, canvasBodyRef)
  const { band, onCanvasMouseDown, onCanvasContextMenuCapture } = useRubberBand(swapMode, cardEls, canvasBodyRef)
  const { activeIdx, setActiveIdx, gridFocused, setGridFocused, onGridKeyDown } = useGridKeyboardNav(
    pages,
    swapMode,
    cardEls,
    select,
    setPreviewPage
  )

  // 兜底清除拖放高亮，避免拖出窗口外或取消拖放时残留在屏幕上
  useEffect(() => {
    if (!fileDrag) return
    const clearDrag = (): void => setFileDrag(false)
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('drop', clearDrag)
    return () => {
      window.removeEventListener('dragend', clearDrag)
      window.removeEventListener('drop', clearDrag)
    }
  }, [fileDrag])

  const sourceNameMap = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const setCardRef = useCallback((pageId: string, el: HTMLElement | null) => {
    if (el) cardEls.current.set(pageId, el)
    else cardEls.current.delete(pageId)
  }, [])

  const onCardClick = useCallback(
    (e: React.MouseEvent, pageId: string, index: number) => {
      setActiveIdx(index)
      if (useDocStore.getState().swapMode) {
        handleSwapClick(pageId)
      } else {
        const multi = e.ctrlKey || e.metaKey
        select(pageId, { ctrl: multi, shift: e.shiftKey, toggle: !multi && !e.shiftKey })
      }
    },
    [setActiveIdx, handleSwapClick, select]
  )

  const onCardDoubleClick = useCallback(
    (pageId: string) => {
      if (!useDocStore.getState().swapMode) setPreviewPage(pageId)
    },
    [setPreviewPage]
  )

  const onCardContextMenu = useCallback(
    (e: React.MouseEvent, pageId: string) => {
      e.preventDefault()
      const st = useDocStore.getState()
      if (!st.selectedIds.includes(pageId) && !st.swapMode) select(pageId, {})
      ctxPageId.current = pageId
      setCtx({ x: e.clientX, y: e.clientY })
    },
    [select]
  )

  const onCardRotateCw = useCallback((pageId: string) => rotate([pageId], 1), [rotate])
  const onCardDelete = useCallback((pageId: string) => removePages([pageId]), [removePages])

  const onEmptyImport = async (): Promise<void> => {
    const paths = await window.api.openFiles()
    if (paths.length > 0) void importPaths(paths)
  }

  const onFileDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setFileDrag(false)
    if (isDragging) {
      dropCard(e)
      return
    }
    const allFiles = Array.from(e.dataTransfer.files)
    const files = allFiles.filter((f) => SUPPORTED_EXT_REGEX.test(f.name))
    if (files.length > 0) {
      void importDroppedFiles(files)
    } else if (allFiles.length > 0) {
      useUiStore.getState().toast('error', '所拖入的文件格式暂不支持（支持 PDF / Word / Excel / PPT / 常见图片）')
    }
  }

  const onCtxAction = (action: PageCtxAction): void => {
    const pageId = ctxPageId.current
    setCtx(null)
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

  return (
    <div className="canvas">
      {pages.length > 0 && (
        <div className="canvas-head">
          <span className="title">共 {pages.length} 页</span>
          {swapMode ? (
            <span className="swap-pill">
              <Icon name="swap" size={12} />
              两页互换模式：依次点击两页互换位置（Esc 退出）
            </span>
          ) : (
            <span className="ch-hint">拖动调整顺序 · 多选可成组拖动</span>
          )}
          <div className="spacer" />
          <button type="button" className="ch-btn" onClick={selectAll}>
            全选
          </button>
          {selectedIds.length > 0 && (
            <button type="button" className="ch-btn" onClick={clearSelection}>
              取消选择（{selectedIds.length}）
            </button>
          )}
          <div className="zoom-group" title="调节画布缩略图显示大小（不影响实际打印尺寸）">
            <button type="button" className="ch-btn icon-only" onClick={() => setViewZoom(viewZoom - 15)} title="缩小缩略图（不影响打印尺寸）">
              <Icon name="zoomOut" size={13} />
            </button>
            <input
              type="range"
              min={40}
              max={220}
              value={viewZoom}
              onChange={(e) => setViewZoom(Number(e.target.value))}
              style={{ width: 82 }}
              title={`缩略图显示比例 ${viewZoom}%（不影响实际打印尺寸）`}
            />
            <button type="button" className="ch-btn icon-only" onClick={() => setViewZoom(viewZoom + 15)} title="放大缩略图（不影响打印尺寸）">
              <Icon name="zoomIn" size={13} />
            </button>
            <span className="zoom-pct">{viewZoom}%</span>
          </div>
        </div>
      )}

      <div
        ref={canvasBodyRef}
        className={`canvas-body ${fileDrag ? 'dragover' : ''}`}
        onMouseDown={onCanvasMouseDown}
        onContextMenuCapture={onCanvasContextMenuCapture}
        onDragOver={(e) => {
          if (isDragging) {
            overGrid(e)
            return
          }
          if (Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault()
            setFileDrag(true)
          }
        }}
        onDragLeave={(e) => {
          // 仅在真正离开容器子树时取消高亮，防止子元素穿出残留或闪烁
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setFileDrag(false)
          }
        }}
        onDrop={onFileDrop}
      >
        {pages.length === 0 ? (
          <EmptyDropState onImport={() => void onEmptyImport()} onScan={openScanModal} />
        ) : (
          <div
            className="page-grid"
            style={{ ['--thumb-w' as never]: `${162 * (viewZoom / 100)}px` }}
            tabIndex={0}
            onFocus={() => setGridFocused(true)}
            onBlur={() => setGridFocused(false)}
            onKeyDown={onGridKeyDown}
          >
            {pages.map((page, index) => (
              <PageCard
                key={page.id}
                page={page}
                index={index}
                keynav={gridFocused && index === activeIdx}
                sourceName={sources.length > 1 ? sourceNameMap.get(page.sourceId) : undefined}
                selected={selectedSet.has(page.id)}
                dragging={dragSet.has(page.id)}
                draggable={!swapMode}
                swapFirst={swapFirstId === page.id}
                dropPos={dropTarget?.id === page.id ? dropTarget.pos : null}
                cardStyle={isDragging ? cardStyleFor(page, index) : undefined}
                cardRef={setCardRef}
                onCardClick={onCardClick}
                onCardDoubleClick={onCardDoubleClick}
                onCardContextMenu={onCardContextMenu}
                onPreview={setPreviewPage}
                onRotateCw={onCardRotateCw}
                onDelete={onCardDelete}
                onDragStart={startDrag}
                onDragOver={overCard}
                onDrop={dropCard}
                onDragEnd={endDrag}
              />
            ))}
          </div>
        )}
      </div>

      {band && (
        <div
          className="rubber-band"
          style={{
            left: Math.min(band.x1, band.x2),
            top: Math.min(band.y1, band.y2),
            width: Math.abs(band.x2 - band.x1),
            height: Math.abs(band.y2 - band.y1)
          }}
        />
      )}

      {ctx && <PageContextMenu x={ctx.x} y={ctx.y} onClose={() => setCtx(null)} onAction={onCtxAction} />}

      <input
        ref={insertInput}
        type="file"
        accept={FILE_ACCEPT_ATTR}
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length > 0) void insertAfter(ctxPageId.current ?? selectedIds[selectedIds.length - 1] ?? null, files)
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept={FILE_ACCEPT_ATTR}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          const pageId = ctxPageId.current ?? selectedIds[0]
          if (file && pageId) void replacePage(pageId, file)
        }}
      />
    </div>
  )
}
