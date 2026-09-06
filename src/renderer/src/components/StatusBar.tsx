import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'
import { effectivePaperOrientation, MODE_NAMES } from '../engine/layout'

export function StatusBar() {
  const pages = useDocStore((s) => s.pages)
  const sources = useDocStore((s) => s.sources)
  const selectedIds = useDocStore((s) => s.selectedIds)
  const settings = useUiStore((s) => s.printSettings)
  const viewZoom = useUiStore((s) => s.viewZoom)

  const eff = effectivePaperOrientation(settings)

  return (
    <div className="statusbar">
      <span>{pages.length} 页</span>
      <span className="dot" />
      <span>{sources.length} 个文件</span>
      <span className="dot" />
      <span>已选 {selectedIds.length}</span>
      <div className="sb-right">
        <span>{MODE_NAMES[settings.mode]}</span>
        <span className="dot" />
        <span>
          {eff.paper} · {eff.orientation === 'portrait' ? '纵向' : '横向'}
        </span>
        <span className="dot" />
        <span>视图 {viewZoom}%</span>
      </div>
    </div>
  )
}
