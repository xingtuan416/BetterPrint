import { Icon } from '../../components/Icons'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

/** 右下角 Toast 通知 */
export function Toasts() {
  const toasts = useUiStore((s) => s.toasts)
  const dismiss = useUiStore((s) => s.dismissToast)

  if (toasts.length === 0) return null
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          <Icon
            className="t-icon"
            name={t.type === 'success' ? 'checkCircle' : t.type === 'error' ? 'alert' : 'info'}
            size={16}
          />
          <div style={{ flex: 1 }}>{t.text}</div>
          <button className="t-close" onClick={() => dismiss(t.id)}>
            <Icon name="close" size={11} />
          </button>
        </div>
      ))}
    </div>
  )
}

/** 导入进度浮层 */
export function ImportOverlay() {
  const importing = useDocStore((s) => s.importing)
  if (!importing) return null
  const pct = importing.total > 0 ? Math.round((importing.current / importing.total) * 100) : 0
  return (
    <div className="import-mask">
      <div className="import-card">
        <h3>正在导入文档</h3>
        <div className="i-sub" title={importing.label}>
          {importing.label}
          {importing.total > 1 ? `（${Math.min(importing.current + 1, importing.total)} / ${importing.total}）` : ''}
        </div>
        <div className="bar">
          <i style={{ width: `${Math.max(6, pct)}%` }} />
        </div>
      </div>
    </div>
  )
}
