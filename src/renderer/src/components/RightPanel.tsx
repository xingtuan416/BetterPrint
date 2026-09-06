import { Icon } from './Icons'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'
import type { PageNumPosition, PrintMode } from '../types'

const MODES: { id: PrintMode; name: string; desc: string; icon: string }[] = [
  { id: 'standard', name: '标准打印', desc: '每面 1 / 2 / 4 页', icon: 'modeStandard' },
  { id: 'booklet', name: '小册子', desc: '骑马钉页序，折叠装订成册', icon: 'modeBooklet' },
  { id: 'book', name: '书页打印', desc: '每面 2 页按阅读顺序', icon: 'modeBook' },
  { id: 'exam', name: '试卷打印', desc: 'A3 对折还原真实试卷', icon: 'modeExam' }
]

const PAPER_LABEL: Record<string, string> = { A4: 'A4', A3: 'A3', Letter: 'Letter' }

const POSITIONS: { id: PageNumPosition; cls: string; label: string }[] = [
  { id: 'top-left', cls: 'tl', label: '左上' },
  { id: 'top-center', cls: 'tc', label: '上中' },
  { id: 'top-right', cls: 'tr', label: '右上' },
  { id: 'bottom-left', cls: 'bl', label: '左下' },
  { id: 'bottom-center', cls: 'bc', label: '下中' },
  { id: 'bottom-right', cls: 'br', label: '右下' }
]

function Field({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div className="f-label">
        <span>{label}</span>
        {value !== undefined && <span className="f-value">{value}</span>}
      </div>
      {children}
    </div>
  )
}

function Seg<T extends string | number>({
  value,
  options,
  onChange,
  disabled
}: {
  value: T
  options: { v: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={String(o.v)} className={o.v === value ? 'active' : ''} onClick={() => onChange(o.v)} disabled={disabled}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function SwitchRow({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="field">
      <div className="f-label" style={{ cursor: 'pointer' }} onClick={() => onChange(!on)}>
        <span>{label}</span>
        <span className={`switch ${on ? 'on' : ''}`} />
      </div>
    </div>
  )
}

export function RightPanel() {
  const settings = useUiStore((s) => s.printSettings)
  const update = useUiStore((s) => s.updatePrint)
  const setMode = useUiStore((s) => s.setMode)
  const appPrefs = useUiStore((s) => s.appPrefs)
  const setAppPref = useUiStore((s) => s.setAppPref)
  const openPrintPreview = useUiStore((s) => s.openPrintPreview)
  const selectedCount = useDocStore((s) => s.selectedIds.length)
  const pageCount = useDocStore((s) => s.pages.length)

  const pn = settings.pageNumbers
  const updatePn = (partial: Partial<typeof pn>): void => update({ pageNumbers: { ...pn, ...partial } })

  const orientationLocked = settings.mode !== 'standard'
  const paperLocked = settings.mode === 'exam' && settings.examStyle === 'fold'

  return (
    <div className="panel right">
      <div className="panel-title">打印模式</div>
      <div className="panel-scroll">
        <div className="mode-grid">
          {MODES.map((m) => (
            <button key={m.id} className={`mode-card ${settings.mode === m.id ? 'active' : ''}`} onClick={() => setMode(m.id)}>
              <span className="m-check">
                <Icon name="check" size={11} />
              </span>
              <div className="m-icon">
                <Icon name={m.icon} size={17} />
              </div>
              <div className="m-name">{m.name}</div>
              <div className="m-desc">{m.desc}</div>
            </button>
          ))}
        </div>

        <div style={{ height: 8 }} />

        {settings.mode === 'standard' && (
          <Field label="每面页数">
            <Seg
              value={settings.perSheet}
              options={[
                { v: 1 as const, label: '1 页' },
                { v: 2 as const, label: '2 页' },
                { v: 4 as const, label: '4 页' }
              ]}
              onChange={(v) => update({ perSheet: v })}
            />
          </Field>
        )}

        {settings.mode === 'booklet' && (
          <div className="callout">
            <Icon name="info" size={15} />
            <span>
              双面打印请选择「<b>沿长边翻转</b>」。打印后按纸张顺序叠放，沿中缝对折装订即成小册子。
            </span>
          </div>
        )}

        {settings.mode === 'book' && (
          <>
            <Field label="排布方向">
              <Seg
                value={settings.bookDirection}
                options={[
                  { v: 'vertical' as const, label: '上下排列' },
                  { v: 'horizontal' as const, label: '左右排列' }
                ]}
                onChange={(v) => update({ bookDirection: v })}
              />
            </Field>
            <Field label="装订线留白" value={`${settings.gutter} mm`}>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={settings.gutter}
                onChange={(e) => update({ gutter: Number(e.target.value) })}
              />
            </Field>
          </>
        )}

        {settings.mode === 'exam' && (
          <>
            <Field label="试卷版式">
              <Seg
                value={settings.examStyle}
                options={[
                  { v: 'fold' as const, label: 'A3 对折' },
                  { v: 'compact' as const, label: '紧凑 2合1' }
                ]}
                onChange={(v) => update({ examStyle: v })}
              />
            </Field>
            {settings.examStyle === 'fold' && (
              <div className="callout">
                <Icon name="info" size={15} />
                <span>使用 <b>A3 横向</b>纸张双面打印，每面左右两页，对折后即为标准 A4 试卷册。</span>
              </div>
            )}
          </>
        )}

        <div className="panel-title" style={{ paddingLeft: 4 }}>纸张与布局</div>

        <Field label="纸张大小">
          <select
            value={settings.paper}
            onChange={(e) => update({ paper: e.target.value as typeof settings.paper })}
            disabled={paperLocked}
            style={{ width: '100%' }}
            title={paperLocked ? 'A3 对折模式固定使用 A3 纸' : undefined}
          >
            <option value="A4">A4（210 × 297 mm）</option>
            <option value="A3">A3（297 × 420 mm）</option>
            <option value="Letter">Letter（8.5 × 11 in）</option>
          </select>
        </Field>

        <Field label="打印方向" value={orientationLocked ? '由所选模式决定' : undefined}>
          <Seg
            value={settings.orientation}
            options={[
              { v: 'portrait' as const, label: '纵向' },
              { v: 'landscape' as const, label: '横向' }
            ]}
            onChange={(v) => update({ orientation: v })}
            disabled={orientationLocked}
          />
        </Field>

        <Field label="页边距" value={`${settings.margin} mm`}>
          <input
            type="range"
            min={0}
            max={25}
            step={1}
            value={settings.margin}
            onChange={(e) => update({ margin: Number(e.target.value) })}
          />
        </Field>

        <Field label="缩放模式" value={settings.zoomMode === 'custom' ? `${settings.zoomPercent}%` : undefined}>
          <Seg
            value={settings.zoomMode}
            options={[
              { v: 'fit' as const, label: '适应页面' },
              { v: 'actual' as const, label: '实际大小' },
              { v: 'custom' as const, label: '自定义' }
            ]}
            onChange={(v) => update({ zoomMode: v })}
          />
          {settings.zoomMode === 'custom' && (
            <input
              type="range"
              min={50}
              max={200}
              step={5}
              value={settings.zoomPercent}
              onChange={(e) => update({ zoomPercent: Number(e.target.value) })}
              style={{ marginTop: 4 }}
            />
          )}
        </Field>

        <div className="panel-title" style={{ paddingLeft: 4 }}>页面编号</div>

        <SwitchRow label="显示页码" on={pn.enabled} onChange={(v) => updatePn({ enabled: v })} />

        {pn.enabled && (
          <>
            <Field label="起始页码">
              <input
                type="number"
                min={0}
                max={9999}
                value={pn.start}
                onChange={(e) => updatePn({ start: Math.max(0, Number(e.target.value) || 0) })}
                style={{ width: '100%' }}
              />
            </Field>
            <Field label="页码样式">
              <Seg
                value={pn.style}
                options={[
                  { v: 'plain' as const, label: '1' },
                  { v: 'fraction' as const, label: '1 / N' },
                  { v: 'dashed' as const, label: '- 1 -' }
                ]}
                onChange={(v) => updatePn({ style: v })}
              />
            </Field>
            <Field label="位置">
              <div className="pos-grid">
                {POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    className={`${p.cls} ${pn.position === p.id ? 'active' : ''}`}
                    onClick={() => updatePn({ position: p.id })}
                    title={p.label}
                  />
                ))}
              </div>
            </Field>
            <Field label="字号" value={`${pn.size} pt`}>
              <input type="range" min={8} max={22} step={1} value={pn.size} onChange={(e) => updatePn({ size: Number(e.target.value) })} />
            </Field>
          </>
        )}

        <div className="panel-title" style={{ paddingLeft: 4 }}>体验</div>

        <SwitchRow
          label="导入后自动打开双面向导"
          on={appPrefs.autoWizard}
          onChange={(v) => setAppPref({ autoWizard: v })}
        />

        <SwitchRow
          label="用本机 Office/WPS 转换 Word（更精确）"
          on={appPrefs.useOfficeConvert}
          onChange={(v) => setAppPref({ useOfficeConvert: v })}
        />
        <div style={{ fontSize: 10.5, color: 'var(--text-3)', lineHeight: 1.6, margin: '-6px 0 13px' }}>
          开启后 .docx 将调用本机 Word/WPS/LibreOffice 转换为 PDF 再打印，版式与 Word 原生输出一致，但导入变慢。
          .doc / .xls / .ppt 等老格式始终走本机转换，未安装组件时会提示。
        </div>

        <div className="panel-title" style={{ paddingLeft: 4 }}>输出</div>

        <SwitchRow label="灰度打印（黑白）" on={settings.grayscale} onChange={(v) => update({ grayscale: v })} />

        <Field label="打印份数">
          <input
            type="number"
            min={1}
            max={999}
            value={settings.copies}
            onChange={(e) => update({ copies: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })}
            style={{ width: '100%' }}
          />
        </Field>

        <Field label="页面范围" value={settings.rangeMode === 'selected' ? `已选 ${selectedCount} 页` : undefined}>
          <Seg
            value={settings.rangeMode}
            options={[
              { v: 'all' as const, label: '全部' },
              { v: 'selected' as const, label: '选中页' },
              { v: 'custom' as const, label: '自定义' }
            ]}
            onChange={(v) => update({ rangeMode: v })}
          />
          {settings.rangeMode === 'custom' && (
            <input
              type="text"
              placeholder="如：1-3,5,8-"
              value={settings.rangeText}
              onChange={(e) => update({ rangeText: e.target.value })}
              style={{ width: '100%', marginTop: 5 }}
            />
          )}
        </Field>

        <div style={{ height: 4 }} />
        <div style={{ fontSize: 11, color: 'var(--text-3)', lineHeight: 1.7 }}>
          共 {pageCount} 页 · {PAPER_LABEL[settings.paper]} · 每次导入的打印参数会自动记忆
        </div>
      </div>

      <div className="panel-cta">
        <button className="cta-btn" onClick={() => openPrintPreview(true)} disabled={pageCount === 0}>
          <Icon name="print" size={16} />
          一键双面打印
        </button>
        <button className="cta-sub" onClick={() => openPrintPreview(false)} disabled={pageCount === 0}>
          <Icon name="eye" size={14} />
          先看打印预览
        </button>
      </div>
    </div>
  )
}
