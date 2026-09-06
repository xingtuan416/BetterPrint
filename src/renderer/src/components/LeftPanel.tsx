import { Icon } from './Icons'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'
import type { PageKind } from '../types'

const KIND_LABEL: Record<PageKind, string> = {
  pdf: 'PDF 文档',
  docx: 'Word 文档',
  image: '图片'
}

function SourceIcon({ kind }: { kind: PageKind }) {
  return (
    <div className="s-icon">
      <Icon name={kind === 'image' ? 'image' : 'file'} size={16} />
    </div>
  )
}

export function LeftPanel() {
  const sources = useDocStore((s) => s.sources)
  const removeSource = useDocStore((s) => s.removeSource)
  const importPaths = useDocStore((s) => s.importPaths)
  const recents = useUiStore((s) => s.recents)
  const removeRecent = useUiStore((s) => s.removeRecent)

  return (
    <div className="panel left">
      <div className="panel-title">
        来源文件
        {sources.length > 0 && <span style={{ fontWeight: 500, letterSpacing: 0 }}>{sources.length}</span>}
      </div>
      <div className="panel-scroll">
        {sources.length === 0 ? (
          <div className="empty-hint">
            尚未导入文件。
            <br />
            点击工具栏「导入」按钮，或将 PDF / Word / 图片直接拖入窗口。
          </div>
        ) : (
          sources.map((src) => (
            <div className="source-item" key={src.id} title={src.path ?? src.name}>
              <SourceIcon kind={src.kind} />
              <div className="s-meta">
                <div className="s-name">{src.name}</div>
                <div className="s-sub">
                  {KIND_LABEL[src.kind]} · {src.pageIds.length} 页
                </div>
              </div>
              <button className="s-remove" onClick={() => removeSource(src.id)} title="移除该文件的页面">
                <Icon name="trash" size={13} />
              </button>
            </div>
          ))
        )}

        {recents.length > 0 && (
          <>
            <div className="panel-title" style={{ paddingLeft: 4, marginTop: 10 }}>
              <Icon name="clock" size={12} />
              最近文件
            </div>
            {recents.map((r) => (
              <div key={r.path} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <button
                  className="recent-item"
                  onClick={() => void importPaths([r.path])}
                  title={r.path}
                >
                  <Icon name="file" size={13} />
                  <span className="r-name">{r.name}</span>
                </button>
                <button
                  className="s-remove"
                  style={{ opacity: 0.55 }}
                  onClick={() => removeRecent(r.path)}
                  title="从最近列表移除"
                >
                  <Icon name="close" size={11} />
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
