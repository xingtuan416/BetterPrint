import { getFileExt } from '../../../../shared/formats'
import { Icon } from '../../components/Icons'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import type { SourceFile } from '../../types'

/** 结合原文件扩展名展示真实格式徽标与文案，避免转换后的 Word/Excel/PPT 被标成 PDF */
function describeSource(src: SourceFile): { tag: string; label: string; badgeCls: string } {
  const ext = getFileExt(src.name)
  if (ext === 'doc' || ext === 'docx') return { tag: 'DOC', label: 'Word 文档', badgeCls: 'docx' }
  if (ext === 'xls' || ext === 'xlsx') return { tag: 'XLS', label: 'Excel 表格', badgeCls: 'docx' }
  if (ext === 'ppt' || ext === 'pptx') return { tag: 'PPT', label: '演示文稿', badgeCls: 'docx' }
  if (src.kind === 'image') return { tag: 'IMG', label: '图片', badgeCls: 'image' }
  if (src.kind === 'docx') return { tag: 'DOC', label: 'Word 文档', badgeCls: 'docx' }
  return { tag: 'PDF', label: 'PDF 文档', badgeCls: 'pdf' }
}

export function LeftPanel() {
  const sources = useDocStore((s) => s.sources)
  const removeSource = useDocStore((s) => s.removeSource)
  const clearAll = useDocStore((s) => s.clearAll)
  const importPaths = useDocStore((s) => s.importPaths)
  const recents = useUiStore((s) => s.recents)
  const removeRecent = useUiStore((s) => s.removeRecent)

  return (
    <div className="panel left">
      <div className="panel-title">
        <span>已导入文件</span>
        {sources.length > 0 && <span className="pt-count">{sources.length}</span>}
        {sources.length > 0 && (
          <button
            type="button"
            className="pt-clear"
            onClick={clearAll}
            title="清空当前打印队列中的全部页面（不删除原文件，可按 Ctrl+Z 撤销）"
          >
            清空
          </button>
        )}
      </div>
      <div className="panel-scroll">
        {sources.length === 0 ? (
          <div className="empty-hint">
            尚未导入文件
            <br />
            可一次添加多个文件合并排版
          </div>
        ) : (
          sources.map((src) => {
            const meta = describeSource(src)
            return (
              <div className="source-item" key={src.id} title={src.path ?? src.name}>
                <div className={`s-badge ${meta.badgeCls}`}>{meta.tag}</div>
                <div className="s-meta">
                  <div className="s-name">{src.name}</div>
                  <div className="s-sub">
                    {meta.label} · {src.pageIds.length} 页
                  </div>
                </div>
                <button
                  type="button"
                  className="s-remove"
                  onClick={() => removeSource(src.id)}
                  title="从当前打印队列移除此文件的全部页面（不删除硬盘原文件）"
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
            )
          })
        )}

        {recents.length > 0 && (
          <>
            <div className="panel-title" style={{ paddingLeft: 4, marginTop: 12 }}>
              <Icon name="clock" size={12} />
              最近导入
            </div>
            {recents.map((r) => (
              <div className="recent-row" key={r.path}>
                <button
                  type="button"
                  className="recent-item"
                  onClick={() => void importPaths([r.path])}
                  title={`点击重新导入：${r.path}`}
                >
                  <Icon name="file" size={13} />
                  <span className="r-name">{r.name}</span>
                </button>
                <button
                  type="button"
                  className="s-remove"
                  onClick={() => removeRecent(r.path)}
                  title="从历史记录中移除"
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
