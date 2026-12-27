import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../components/Icons'

export type PageCtxAction =
  | 'preview'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'up'
  | 'down'
  | 'front'
  | 'end'
  | 'insert'
  | 'replace'
  | 'delete'

interface PageContextMenuProps {
  x: number
  y: number
  onClose: () => void
  onAction: (action: PageCtxAction) => void
}

export function PageContextMenu({ x, y, onClose, onAction }: PageContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    // 使用 offsetWidth/offsetHeight 避免 popIn 缩放动画(0.96)低估菜单尺寸导致底部裁切
    const w = el.offsetWidth
    const h = el.offsetHeight
    const pad = 8
    const left = Math.max(pad, Math.min(x, window.innerWidth - w - pad))
    const top = Math.max(pad, Math.min(y, window.innerHeight - h - pad))
    setPos({ left, top })
  }, [x, y])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <>
      <div
        style={{ position: 'fixed', inset: 0, zIndex: 270 }}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />
      <div ref={menuRef} className="ctx-menu" style={{ left: pos.left, top: pos.top, zIndex: 280 }}>
        <button type="button" onClick={() => onAction('preview')}>
          <Icon name="eye" size={14} /> 查看大图
        </button>
        <button type="button" onClick={() => onAction('rotate-cw')}>
          <Icon name="rotateCw" size={14} /> 向右旋转 90°
        </button>
        <button type="button" onClick={() => onAction('rotate-ccw')}>
          <Icon name="rotateCcw" size={14} /> 向左旋转 90°
        </button>
        <div className="ctx-sep" />
        <button type="button" onClick={() => onAction('up')}>向前移一位</button>
        <button type="button" onClick={() => onAction('down')}>向后移一位</button>
        <button type="button" onClick={() => onAction('front')}>移到第 1 页</button>
        <button type="button" onClick={() => onAction('end')}>移到最后一页</button>
        <div className="ctx-sep" />
        <button type="button" onClick={() => onAction('insert')}>
          <Icon name="insert" size={14} /> 在此页后插入新文件…
        </button>
        <button type="button" onClick={() => onAction('replace')}>
          <Icon name="replace" size={14} /> 用其他文件替换此页…
        </button>
        <div className="ctx-sep" />
        <button type="button" className="danger" onClick={() => onAction('delete')}>
          <Icon name="trash" size={14} /> 从队列移除此页
        </button>
      </div>
    </>
  )
}
