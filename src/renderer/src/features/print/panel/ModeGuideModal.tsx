import { useEffect } from 'react'
import { Icon } from '../../../components/Icons'
import type { PrintMode, PrintSettings } from '../../../types'
import { ModeAnimation, PRINT_MODES } from './ModeAnimations'

interface ModeGuideModalProps {
  currentMode: PrintMode
  onSelectMode: (mode: PrintMode) => void
  onApplyPreset: (partial: Partial<PrintSettings>, toastMsg: string) => void
  onClose: () => void
}

const QUICK_SCENARIOS: {
  label: string
  preset: Partial<PrintSettings>
  toast: string
}[] = [
  {
    label: '正常双面打课本 / 书',
    preset: { mode: 'standard', perSheet: 1, orientation: 'portrait' },
    toast: '已设为「常规逐页 · 1 页/面 · 纵向」：第 1 页印正面、第 2 页印背面，点右下角即可双面打印'
  },
  {
    label: '对折成半大小册子',
    preset: { mode: 'booklet' },
    toast: '已设为「对折小册子」：双面印完沿中缝对折订装即成 A5 小册'
  },
  {
    label: '省纸 2 合 1 打孔装订',
    preset: { mode: 'book', bookDirection: 'horizontal', gutter: 12 },
    toast: '已设为「双页装订」：每面按顺序排 2 页并预留 12 mm 左侧装订白边'
  },
  {
    label: 'A3 真实双面考卷',
    preset: { mode: 'exam', examStyle: 'fold' },
    toast: '已设为「试卷打印 · A3 对折」：A3 横向双面印完对折即成标准 A4 试卷册'
  }
]

/** 打印模式动画图解弹窗：按场景速选 + 4 种模式动画对比 + 打印流程说明 */
export function ModeGuideModal({ currentMode, onSelectMode, onApplyPreset, onClose }: ModeGuideModalProps) {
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
    <div className="mode-guide-mask" onClick={onClose} role="dialog" aria-modal="true" aria-label="打印模式与流程说明">
      <div className="mode-guide-card" onClick={(e) => e.stopPropagation()}>
        <div className="mg-head">
          <div>
            <h3>不知道怎么选？按你的成品效果一键对应</h3>
            <p>先选「每张纸怎么排」，再用右下角「手动双面向导」或「直接打印」完成出纸</p>
          </div>
          <button type="button" className="wiz-close" onClick={onClose} title="关闭说明（Esc）">
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="mg-quick">
          <span className="mg-quick-label">常见场景一键套用：</span>
          {QUICK_SCENARIOS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              className="mg-quick-pill"
              onClick={() => {
                onApplyPreset(sc.preset, sc.toast)
                onClose()
              }}
            >
              {sc.label}
            </button>
          ))}
        </div>

        <div className="mg-grid">
          {PRINT_MODES.map((m) => {
            const active = m.id === currentMode
            return (
              <button
                key={m.id}
                type="button"
                className={`mg-item ${active ? 'active' : ''}`}
                onClick={() => {
                  onSelectMode(m.id)
                  onClose()
                }}
              >
                <div className="mg-item-top">
                  <span className="mg-icon">
                    <Icon name={m.icon} size={16} />
                  </span>
                  <span className="mg-name">{m.name}</span>
                  <span className="mg-tag">{m.paperTag}</span>
                </div>
                <ModeAnimation mode={m.id} />
                <p className="mg-detail">{m.detail}</p>
                <div className="mg-foot">
                  <span className="mg-best">{m.bestFor}</span>
                  <span className={`mg-action ${active ? 'active' : ''}`}>
                    {active ? (
                      <>
                        <Icon name="check" size={11} />
                        当前模式
                      </>
                    ) : (
                      '使用此模式'
                    )}
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        <div className="mg-flow-foot">
          <Icon name="info" size={15} />
          <span>
            <b>选好模式后怎么打印？</b> 普通单面打印机打双面 → 点右下角「<b>启动手动双面向导</b>」（先打正面、翻面再打反面）；自带自动双面或只需单面 → 进「<b>排版预览</b>」点「<b>直接打印全部</b>」；发去打印店 → 点「<b>导出排版 PDF</b>」。
          </span>
        </div>
      </div>
    </div>
  )
}
