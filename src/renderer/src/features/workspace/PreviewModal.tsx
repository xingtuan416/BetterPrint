import { useEffect, useRef } from 'react'
import { Icon } from '../../components/Icons'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

/** 单页大图预览浮层 */
export function PreviewModal() {
  const pageId = useUiStore((s) => s.previewPageId)
  const setPage = useUiStore((s) => s.setPreviewPage)
  const pages = useDocStore((s) => s.pages)
  const rotate = useDocStore((s) => s.rotate)
  const removePages = useDocStore((s) => s.removePages)
  const modalRef = useRef<HTMLDivElement>(null)

  const index = pageId ? pages.findIndex((p) => p.id === pageId) : -1
  const page = index >= 0 ? pages[index] : null

  // 被预览页已从队列删除时主动清理 previewPageId，避免残留阻断全局快捷键
  useEffect(() => {
    if (pageId && index === -1) setPage(null)
  }, [pageId, index, setPage])

  // 打开大图时主动移焦至弹窗容器，防止底层 .page-grid 保持焦点导致方向键/Enter 修改背后选区
  useEffect(() => {
    if (!pageId || index === -1) return
    modalRef.current?.focus()
  }, [pageId, index])

  useEffect(() => {
    if (!pageId || index === -1) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault()
        setPage(pages[index - 1].id)
      } else if (e.key === 'ArrowRight' && index < pages.length - 1) {
        e.preventDefault()
        setPage(pages[index + 1].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pageId, index, pages, setPage])

  if (!pageId || !page || index === -1) return null

  const rotatedSideways = page.rotation % 180 === 90

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      className="overlay preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label="大图预览"
      onClick={() => setPage(null)}
      style={{ outline: 'none' }}
    >
      {index > 0 && (
        <button
          type="button"
          className="pm-nav prev"
          onClick={(e) => {
            e.stopPropagation()
            setPage(pages[index - 1].id)
          }}
          title="上一页（←）"
        >
          <Icon name="chevronLeft" size={20} />
        </button>
      )}
      {index < pages.length - 1 && (
        <button
          type="button"
          className="pm-nav next"
          onClick={(e) => {
            e.stopPropagation()
            setPage(pages[index + 1].id)
          }}
          title="下一页（→）"
        >
          <Icon name="chevronRight" size={20} />
        </button>
      )}

      <div className="pm-body">
        <img
          className="pm-img"
          src={page.url}
          alt={`第 ${index + 1} 页`}
          style={{
            transform: `rotate(${page.rotation}deg)`,
            maxWidth: rotatedSideways ? 'calc(100cqh - 24px)' : '100%',
            maxHeight: rotatedSideways ? 'calc(100cqw - 24px)' : '100%'
          }}
          onClick={(e) => e.stopPropagation()}
          draggable={false}
        />
      </div>

      <div className="pm-foot" onClick={(e) => e.stopPropagation()}>
        <span style={{ padding: '0 6px', fontVariantNumeric: 'tabular-nums' }}>
          第 {index + 1} / {pages.length} 页 · 原第 {page.sourcePage} 页
        </span>
        <span className="pf-sep" />
        <button type="button" className="pf-btn" onClick={() => rotate([page.id], -1)} title="向左旋转 90°">
          <Icon name="rotateCcw" size={15} />
        </button>
        <button type="button" className="pf-btn" onClick={() => rotate([page.id], 1)} title="向右旋转 90°">
          <Icon name="rotateCw" size={15} />
        </button>
        <button
          type="button"
          className="pf-btn danger"
          onClick={() => {
            removePages([page.id])
            const rest = useDocStore.getState().pages
            if (rest.length > 0) setPage(rest[Math.min(index, rest.length - 1)].id)
            else setPage(null)
          }}
          title="从打印队列移除此页"
        >
          <Icon name="trash" size={15} />
        </button>
        <span className="pf-sep" />
        <button type="button" className="pf-btn" onClick={() => setPage(null)} title="关闭大图，返回工作台（Esc）">
          <Icon name="close" size={15} />
        </button>
      </div>
    </div>
  )
}
