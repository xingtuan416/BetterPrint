import type { PageNumberSettings, PageNumPosition } from '../../../types'
import { Field, Seg, SwitchRow } from './PanelPrimitives'

const POSITIONS: { id: PageNumPosition; cls: string; label: string }[] = [
  { id: 'top-left', cls: 'tl', label: '纸面左上角' },
  { id: 'top-center', cls: 'tc', label: '纸面上方居中' },
  { id: 'top-right', cls: 'tr', label: '纸面右上角' },
  { id: 'bottom-left', cls: 'bl', label: '纸面左下角' },
  { id: 'bottom-center', cls: 'bc', label: '纸面下方居中' },
  { id: 'bottom-right', cls: 'br', label: '纸面右下角' }
]

export function PageNumberSection({
  pn,
  onChange
}: {
  pn: PageNumberSettings
  onChange: (partial: Partial<PageNumberSettings>) => void
}) {
  return (
    <div className="panel-card">
      <div className="panel-card-title">打印页码</div>
      <SwitchRow
        label="打印时加印页码"
        title="开启后会在每页输出内容上叠加打印页码（不影响原文件）"
        on={pn.enabled}
        onChange={(v) => onChange({ enabled: v })}
      />

      {pn.enabled && (
        <>
          <Field label="页码归属">
            <Seg
              value={pn.scope}
              options={[
                {
                  v: 'page' as const,
                  label: '按逻辑页',
                  title: '多页拼版（小册子 / 双页装订 / 2·4 合 1）时在每个小页单元格内独立印页码'
                },
                {
                  v: 'sheet' as const,
                  label: '按整张纸',
                  title: '无论每面排布几页，每张打印纸面只印 1 个纸面序号'
                }
              ]}
              onChange={(v) => onChange({ scope: v })}
            />
          </Field>
          <Field label="起始编号">
            <input
              type="number"
              min={0}
              max={9999}
              step={1}
              value={pn.start}
              onChange={(e) => onChange({ start: Math.min(9999, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}
              style={{ width: '100%' }}
              title="第 1 页显示的起始数字，例如封面不计页码可设为 0（第 1 页将跳过印制页码）"
            />
          </Field>
          <Field label="页码格式">
            <Seg
              value={pn.style}
              options={[
                { v: 'plain' as const, label: '1', title: '纯数字页码，如 1、2、3' },
                { v: 'fraction' as const, label: '1 / N', title: '当前页 / 总页数，如 1 / 12' },
                { v: 'dashed' as const, label: '- 1 -', title: '两侧短横线样式，如 - 1 -' }
              ]}
              onChange={(v) => onChange({ style: v })}
            />
          </Field>
          <Field label="印制位置">
            <div className="pos-grid">
              {POSITIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`${p.cls} ${pn.position === p.id ? 'active' : ''}`}
                  onClick={() => onChange({ position: p.id })}
                  title={p.label}
                />
              ))}
            </div>
          </Field>
          <Field label="页码字号" value={`${pn.size} pt`}>
            <input
              type="range"
              min={8}
              max={22}
              step={1}
              value={pn.size}
              onChange={(e) => onChange({ size: Number(e.target.value) })}
            />
          </Field>
        </>
      )}
    </div>
  )
}
