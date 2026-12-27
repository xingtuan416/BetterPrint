import { memo } from 'react'
import type { CSSProperties } from 'react'
import { Icon } from '../../components/Icons'
import type { PageItem } from '../../types'

interface PageCardProps {
  page: PageItem
  index: number
  sourceName?: string
  selected: boolean
  dragging: boolean
  draggable: boolean
  swapFirst: boolean
  dropPos: 'before' | 'after' | null
  keynav?: boolean
  cardStyle?: CSSProperties
  cardRef?: (pageId: string, el: HTMLElement | null) => void
  onCardClick: (e: React.MouseEvent, pageId: string, index: number) => void
  onCardDoubleClick: (pageId: string) => void
  onCardContextMenu: (e: React.MouseEvent, pageId: string) => void
  onPreview: (pageId: string) => void
  onRotateCw: (pageId: string) => void
  onDelete: (pageId: string) => void
  onDragStart: (e: React.DragEvent, pageId: string) => void
  onDragOver: (e: React.DragEvent, pageId: string) => void
  onDrop: (e: React.DragEvent) => void
  onDragEnd: () => void
}

export const PageCard = memo(function PageCard({
  page,
  index,
  sourceName,
  selected,
  dragging,
  draggable,
  swapFirst,
  dropPos,
  keynav,
  cardStyle,
  cardRef,
  onCardClick,
  onCardDoubleClick,
  onCardContextMenu,
  onPreview,
  onRotateCw,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: PageCardProps) {
  const rotatedSideways = page.rotation === 90 || page.rotation === 270

  return (
    <div
      ref={(el) => cardRef?.(page.id, el)}
      className={[
        'page-card',
        selected ? 'selected' : '',
        dragging ? 'dragging' : '',
        swapFirst ? 'swap-first' : '',
        keynav ? 'keynav' : '',
        dropPos === 'before' ? 'drop-before' : '',
        dropPos === 'after' ? 'drop-after' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={cardStyle}
      draggable={draggable}
      onDragStart={(e) => onDragStart(e, page.id)}
      onDragOver={(e) => onDragOver(e, page.id)}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onClick={(e) => onCardClick(e, page.id, index)}
      onDoubleClick={() => onCardDoubleClick(page.id)}
      onContextMenu={(e) => onCardContextMenu(e, page.id)}
      title={`第 ${index + 1} 页${sourceName ? ` · ${sourceName}` : ''}（双击大图预览）`}
    >
      <div className="thumb-wrap">
        <img
          src={page.url}
          alt={`第 ${index + 1} 页`}
          loading="lazy"
          decoding="async"
          draggable={false}
          style={
            page.rotation !== 0
              ? {
                  transform: `rotate(${page.rotation}deg)`,
                  maxWidth: rotatedSideways ? '74%' : '100%',
                  maxHeight: rotatedSideways ? '74%' : '100%'
                }
              : undefined
          }
        />
        <span className="badge-num">{index + 1}</span>
        {page.rotation !== 0 && (
          <span className="badge-rot" title={`已旋转 ${page.rotation}°`}>
            <Icon name="rotateCw" size={10} />
            {page.rotation}°
          </span>
        )}
        {sourceName && <span className="badge-src">{sourceName}</span>}
        <div
          className="card-quick"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => onPreview(page.id)} title="查看大图">
            <Icon name="eye" size={13} />
          </button>
          <button type="button" onClick={() => onRotateCw(page.id)} title="向右旋转 90°">
            <Icon name="rotateCw" size={13} />
          </button>
          <button type="button" className="danger" onClick={() => onDelete(page.id)} title="从打印队列移除此页（不删除原文件）">
            <Icon name="trash" size={13} />
          </button>
        </div>
        {swapFirst && (
          <span className="swap-mark">
            <Icon name="swap" size={26} />
          </span>
        )}
      </div>
      <div className="cap">
        <span>第 {index + 1} 页</span>
        <span title={`来自原文件的第 ${page.sourcePage} 页`}>原第 {page.sourcePage} 页</span>
      </div>
    </div>
  )
})
