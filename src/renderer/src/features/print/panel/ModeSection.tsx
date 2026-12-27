import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/Icons'
import { effectivePaperOrientation } from '../../../engine/layout'
import { useUiStore } from '../../../stores/uiStore'
import type { PrintMode, PrintSettings } from '../../../types'
import { getAutoDuplexFlipEdge } from '../printRules'
import { MODE_META_MAP, ModeAnimation, PRINT_MODES } from './ModeAnimations'
import { Field, Seg } from './PanelPrimitives'

const HOVER_DELAY_MS = 320
const LEAVE_GRACE_MS = 90

interface FlowRecipe {
  tag: string
  layout: string
  print: string
  finish: string
}

/** 根据当前模式与参数生成通俗直观的 3 步打印流程指引 */
function buildFlowRecipe(settings: PrintSettings): FlowRecipe {
  const eff = effectivePaperOrientation(settings)
  const flipText = getAutoDuplexFlipEdge(settings) === 'short' ? '沿短边翻转' : '沿长边翻转'
  const orientLabel = eff.orientation === 'portrait' ? '纵向' : '横向'

  if (settings.mode === 'standard') {
    if (settings.perSheet === 1) {
      return {
        tag: '适合正常双面打书本 / 文档',
        layout: `每面印 1 页完整内容（正面第 1 页、背面第 2 页…，${eff.paper} ${orientLabel}）`,
        print: `普通单面机点下方「手动双面向导」分步翻面；自动双面机选「${flipText}」直接印`,
        finish: '印完理齐，在左侧装订或打孔即可像普通课本一样左右翻阅'
      }
    }
    return {
      tag: `每面缩印 ${settings.perSheet} 页省纸`,
      layout: `按原顺序每面缩排 ${settings.perSheet} 页（${eff.paper} ${orientLabel}），大幅节省用纸`,
      print: `普通单面机点「手动双面向导」翻面印；自动双面机选「${flipText}」直接印`,
      finish: '印完按出纸顺序理齐即可装订阅读'
    }
  }

  if (settings.mode === 'booklet') {
    return {
      tag: 'A4 对折成半大小册子',
      layout: `自动按骑马钉重排页码（如 8-1 / 2-7），${eff.paper} 横向每张正反共印 4 页`,
      print: '普通机走「手动双面向导」（驱动保持单面）；自动双面机须勾选「沿短边翻转」',
      finish: '印完按顺序叠齐，沿中间折痕对折并用订书钉装订即成小册子'
    }
  }

  if (settings.mode === 'book') {
    return {
      tag: '省纸 2 合 1 · 无需对折',
      layout: `按顺序每面拼 2 页（${settings.bookDirection === 'horizontal' ? '左右' : '上下'}排列），左侧预留 ${settings.gutter} mm 装订白边`,
      print: `普通单面机走「手动双面向导」翻面印；自动双面机选「${flipText}」直接印`,
      finish: '印完不用对折，直接沿左侧空白区打孔、上抽杆夹或胶装成书'
    }
  }

  if (settings.examStyle === 'fold') {
    return {
      tag: '还原学校真实 A3 考卷',
      layout: '固定使用 A3 横向纸，按考卷页序左右各排 1 页，对折后正是标准 A4',
      print: '放入 A3 纸，普通机走「手动双面向导」；自动双面机须勾选「沿短边翻转」',
      finish: '印完按顺序叠齐，沿中缝对折即为标准 A4 试卷册'
    }
  }

  return {
    tag: '普通纸省纸印试卷',
    layout: `使用 ${eff.paper} 纵向每面上下紧凑排 2 页，无需 A3 打印机也能刷题`,
    print: '普通机走「手动双面向导」翻面印；自动双面机选「沿长边翻转」直接印',
    finish: '印完按顺序理齐，在左侧订装即可做题'
  }
}

export function ModeSection({
  settings,
  onSetMode,
  onUpdate
}: {
  settings: PrintSettings
  onSetMode: (mode: PrintMode) => void
  onUpdate: (partial: Partial<PrintSettings>) => void
}) {
  const [preview, setPreview] = useState<{ mode: PrintMode; top: number } | null>(null)
  const enterTimer = useRef<number | null>(null)
  const leaveTimer = useRef<number | null>(null)
  const anyOverlayOpen = useUiStore(
    (s) => s.printPreviewOpen || Boolean(s.previewPageId) || s.scanModalOpen || s.modeGuideOpen
  )

  const clearTimers = useCallback((): void => {
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
  }, [])

  useEffect(() => () => clearTimers(), [clearTimers])

  const schedulePreview = (mode: PrintMode, el: HTMLElement): void => {
    clearTimers()
    const rect = el.getBoundingClientRect()
    const cardHeight = 258
    const clampedTop = Math.max(94, Math.min(rect.top - 16, window.innerHeight - cardHeight - 36))

    if (preview) {
      setPreview({ mode, top: clampedTop })
      return
    }
    enterTimer.current = window.setTimeout(() => {
      setPreview({ mode, top: clampedTop })
      enterTimer.current = null
    }, HOVER_DELAY_MS)
  }

  const scheduleHide = (): void => {
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
    leaveTimer.current = window.setTimeout(() => {
      setPreview(null)
      leaveTimer.current = null
    }, LEAVE_GRACE_MS)
  }

  const activePreview = anyOverlayOpen ? null : preview
  const previewMeta = activePreview ? MODE_META_MAP[activePreview.mode] : null
  const recipe = buildFlowRecipe(settings)

  return (
    <>
      <div className="mode-grid" onMouseLeave={scheduleHide}>
        {PRINT_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mode-card ${settings.mode === m.id ? 'active' : ''}`}
            onClick={() => onSetMode(m.id)}
            onMouseEnter={(e) => schedulePreview(m.id, e.currentTarget)}
            onFocus={(e) => schedulePreview(m.id, e.currentTarget)}
            onBlur={scheduleHide}
          >
            <span className="m-check">
              <Icon name="check" size={11} />
            </span>
            <div className="m-icon">
              <Icon name={m.icon} size={17} />
            </div>
            <div className="m-name">{m.name}</div>
            <div className="m-desc">{m.shortDesc}</div>
          </button>
        ))}
      </div>

      {activePreview && previewMeta && (
        <div className="mode-hover-pop" style={{ top: activePreview.top }} role="tooltip">
          <div className="mhp-head">
            <span className="mhp-title">{previewMeta.name}</span>
            <span className="mhp-tag">{previewMeta.paperTag}</span>
          </div>
          <ModeAnimation mode={activePreview.mode} />
          <p className="mhp-desc">{previewMeta.detail}</p>
          <div className="mhp-best">{previewMeta.bestFor}</div>
        </div>
      )}

      {settings.mode === 'standard' && (
        <div className="panel-card">
          <Field label="每面排版页数">
            <Seg
              value={settings.perSheet}
              options={[
                { v: 1 as const, label: '1 页/面', title: '正常每面印 1 页完整内容（打印书本/课本/报告选这个）' },
                { v: 2 as const, label: '2 页/面', title: '每面缩印 2 页，省一半纸' },
                { v: 4 as const, label: '4 页/面', title: '每面缩印 4 页，适合 PPT 讲义草稿' }
              ]}
              onChange={(v) => onUpdate({ perSheet: v })}
            />
          </Field>
        </div>
      )}

      {settings.mode === 'book' && (
        <div className="panel-card">
          <Field label="每面 2 页排布方向">
            <Seg
              value={settings.bookDirection}
              options={[
                { v: 'vertical' as const, label: '上下排列' },
                { v: 'horizontal' as const, label: '左右排列' }
              ]}
              onChange={(v) => onUpdate({ bookDirection: v })}
            />
          </Field>
          <Field label="装订侧留白" value={`${settings.gutter} mm`}>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={settings.gutter}
              onChange={(e) => onUpdate({ gutter: Number(e.target.value) })}
            />
          </Field>
        </div>
      )}

      {settings.mode === 'exam' && (
        <div className="panel-card">
          <Field label="试卷排版方式">
            <Seg
              value={settings.examStyle}
              options={[
                { v: 'fold' as const, label: 'A3 对折试卷册' },
                { v: 'compact' as const, label: '普通纸 2 合 1' }
              ]}
              onChange={(v) => onUpdate({ examStyle: v })}
            />
          </Field>
        </div>
      )}

      <div className="flow-card">
        <div className="fc-head">
          <span className="fc-title">当前打印流程</span>
          <span className="fc-tag">{recipe.tag}</span>
        </div>
        <ol className="fc-steps">
          <li>
            <b>排版：</b>
            {recipe.layout}
          </li>
          <li>
            <b>打印：</b>
            {recipe.print}
          </li>
          <li>
            <b>装订：</b>
            {recipe.finish}
          </li>
        </ol>
      </div>
    </>
  )
}
