import { effectivePaperOrientation, MODE_NAMES } from '../../engine/layout'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

export function StatusBar() {
  const pages = useDocStore((s) => s.pages)
  const sources = useDocStore((s) => s.sources)
  const selectedIds = useDocStore((s) => s.selectedIds)
  const settings = useUiStore((s) => s.printSettings)
  const viewZoom = useUiStore((s) => s.viewZoom)

  const eff = effectivePaperOrientation(settings)

  return (
    <div className="statusbar">
      <span>共 {pages.length} 页</span>
      <span className="dot" />
      <span>{sources.length} 个文件</span>
      <span className="dot" />
      <span>已选 {selectedIds.length} 页</span>
      <div className="sb-right">
        <span>{MODE_NAMES[settings.mode]}</span>
        <span className="dot" />
        <span>
          {eff.paper} · {eff.orientation === 'portrait' ? '纵向' : '横向'}
        </span>
        <span className="dot" />
        <span title="画布缩略图显示比例，不影响实际打印尺寸">缩略图 {viewZoom}%</span>
      </div>
    </div>
  )
}
