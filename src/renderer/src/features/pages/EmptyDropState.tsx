import { Icon } from '../../components/Icons'

interface EmptyDropStateProps {
  onImport: () => void
  onScan: () => void
}

export function EmptyDropState({ onImport, onScan }: EmptyDropStateProps) {
  return (
    <div className="empty-state">
      <div className="empty-stage">
        <div className="drop-badge">
          <Icon name="upload" size={26} />
        </div>
        <h2>拖入文件，开始排版与双面打印</h2>
        <p>
          支持 PDF、Word、Excel、PPT、图片或直接调用扫描仪扫描纸质文档；全程本地离线处理，不修改原文件、不上传云端。
        </p>
        <div className="empty-actions">
          <button type="button" className="empty-cta" onClick={onImport}>
            <Icon name="plus" size={16} />
            选择文件导入
          </button>
          <button type="button" className="empty-cta secondary" onClick={onScan}>
            <Icon name="scan" size={16} />
            从扫描仪扫描
          </button>
        </div>
        <div className="feat">
          <span>课本常规双面印</span>
          <span>硬件扫描增强</span>
          <span>对折小册子</span>
          <span>双页装订</span>
          <span>A3 试卷对折</span>
        </div>
      </div>
    </div>
  )
}
