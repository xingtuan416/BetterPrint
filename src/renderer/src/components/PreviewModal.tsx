import { useEffect } from 'react'
import { Icon } from './Icons'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'

/** 单页大图预览浮层 */
export function PreviewModal() {
  const pageId = useUiStore((s) => s.previewPageId)
  const setPage = useUiStore((s) => s.setPreviewPage)
  const pages = useDocStore((s) => s.pages)
  const rotate = useDocStore((s) => s.rotate)
  const removePages = useDocStore((s) => s.removePages)

  const index = pageId ? pages.findIndex((p) => p.id === pageId) : -1
  const page = index >= 0 ? pages[index] : null

  useEffect(() => {
    if (!pageId) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowLeft' && index > 0) setPage(pages[index - 1].id)
      else if (e.key === 'ArrowRight' && index < pages.length - 1) setPage(pages[index + 1].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pageId, index, pages, setPage])

  if (!pageId || !page || index === -1) return null

  return (
    <div className="overlay preview-modal" onClick={() => setPage(null)}>
      {index > 0 && (
        <button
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
          style={{ transform: `rotate(${page.rotation}deg)`, maxWidth: page.rotation % 180 === 90 ? '78%' : undefined, maxHeight: page.rotation % 180 === 90 ? '72%' : undefined }}
          onClick={(e) => e.stopPropagation()}
          draggable={false}
        />
      </div>

      <div className="pm-foot" onClick={(e) => e.stopPropagation()}>
        <span style={{ padding: '0 6px', fontVariantNumeric: 'tabular-nums' }}>
          第 {index + 1} / {pages.length} 页 · 源第 {page.sourcePage} 页
        </span>
        <span style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.14)' }} />
        <button className="pf-btn" onClick={() => rotate([page.id], -1)} title="逆时针旋转">
          <Icon name="rotateCcw" size={15} />
        </button>
        <button className="pf-btn" onClick={() => rotate([page.id], 1)} title="顺时针旋转">
          <Icon name="rotateCw" size={15} />
        </button>
        <button
          className="pf-btn danger"
          onClick={() => {
            removePages([page.id])
            const rest = useDocStore.getState().pages
            if (rest.length > 0) setPage(rest[Math.min(index, rest.length - 1)].id)
            else setPage(null)
          }}
          title="删除此页"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
    </div>
  )
}
