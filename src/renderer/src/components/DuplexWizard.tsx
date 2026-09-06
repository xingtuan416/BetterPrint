import { useEffect, useState } from 'react'
import { Icon } from './Icons'
import { useUiStore } from '../stores/uiStore'
import type { PrintMode } from '../types'

export type WizStep = 'setup' | 'front' | 'flip' | 'back' | 'done'

interface PrinterInfo {
  name: string
  description: string
  status: number
  isDefault: boolean
}

interface DuplexWizardProps {
  mode: PrintMode
  modeName: string
  sheetsCount: number
  /** 打印执行器：由 PrintPreview 提供（控制分批 DOM 与 printing 类） */
  onPrintBatch: (batch: 'front' | 'back' | 'all', reverse?: boolean) => Promise<void>
  /** 补打：第 n（1 起）张纸的正面 / 反面 */
  onReprint: (n: number, side: 'front' | 'back') => Promise<void>
  onDone: () => void
}

const STEP_DOTS: { key: WizStep[]; label: string }[] = [
  { key: ['setup', 'front'], label: '打印正面' },
  { key: ['flip'], label: '翻面' },
  { key: ['back'], label: '打印反面' },
  { key: ['done'], label: '完成' }
]

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** 翻面动画：一张已打印的纸绕左边缘翻过去，露出空白面 */
function FlipAnimation() {
  return (
    <div className="flip-stage" aria-hidden>
      <div className="flip-under">
        <InkLines />
      </div>
      <div className="flip-sheet">
        <div className="flip-face front">
          <InkLines />
        </div>
        <div className="flip-face back">
          <span>空白面</span>
        </div>
      </div>
    </div>
  )
}

function InkLines() {
  return (
    <div className="ink-lines">
      <i style={{ width: '72%' }} />
      <i style={{ width: '88%' }} />
      <i style={{ width: '64%' }} />
      <i style={{ width: '82%' }} />
      <i style={{ width: '46%' }} />
    </div>
  )
}

/**
 * 手动双面打印向导：
 * 单面打印机无法自动双面，向导把打印任务拆成「正面批 → 翻面 → 反面批」，
 * 自动处理正逆序，全程无需在系统打印对话框里做任何设置。
 */
export function DuplexWizard({ mode, modeName, sheetsCount, onPrintBatch, onReprint, onDone }: DuplexWizardProps) {
  const settings = useUiStore((s) => s.printSettings)
  const update = useUiStore((s) => s.updatePrint)
  const toast = useUiStore((s) => s.toast)

  const [step, setStep] = useState<WizStep>('setup')
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [printer, setPrinter] = useState<string>(settings.printerName)
  const [errText, setErrText] = useState<string | null>(null)
  const [reprintNo, setReprintNo] = useState(1)
  const [reprintSide, setReprintSide] = useState<'front' | 'back'>('front')
  const [reprinting, setReprinting] = useState(false)

  const fronts = Math.ceil(sheetsCount / 2)
  const backs = Math.floor(sheetsCount / 2)
  const singleFace = sheetsCount < 2

  useEffect(() => {
    void window.api
      .listPrinters()
      .then((list) => {
        setPrinters(list)
        setPrinter((cur) => {
          if (cur && list.some((p) => p.name === cur)) return cur
          const def = list.find((p) => p.isDefault) ?? list[0]
          return def?.name ?? ''
        })
      })
      .catch(() => setPrinters([]))
  }, [])

  const doPrint = async (batch: 'front' | 'back' | 'all', reverse = false): Promise<boolean> => {
    setErrText(null)
    try {
      await onPrintBatch(batch, reverse)
      return true
    } catch {
      setErrText('打印任务发送失败，请检查打印机连接后重试')
      return false
    }
  }

  const startFront = async (): Promise<void> => {
    setStep('front')
    if (singleFace) {
      await doPrint('all')
      setStep('done')
      return
    }
    const ok = await doPrint('front')
    if (ok) setStep('flip')
    else setStep('setup')
  }

  const startBack = async (): Promise<void> => {
    setStep('back')
    // 出纸面朝下（激光打印机常见）：整叠翻面后先被打印的是最后一张 → 反面按逆序发送
    // 出纸面朝上（喷墨后进纸常见）：先被打印的是最前一张 → 反面按正序发送
    const reverse = settings.duplexOutputFace === 'down'
    const ok = await doPrint('back', reverse)
    if (ok) setStep('done')
    else setStep('flip')
  }

  const reprintFront = async (): Promise<void> => {
    setStep('front')
    const ok = await doPrint('front')
    setStep(ok ? 'flip' : 'setup')
  }

  const activeDot = STEP_DOTS.findIndex((s) => s.key.includes(step))

  return (
    <div className="wizard" onClick={(e) => e.stopPropagation()}>
      <div className="wiz-card">
        <button className="wiz-close" onClick={onDone} title="关闭向导">
          <Icon name="close" size={14} />
        </button>

        <div className="wiz-steps">
          {STEP_DOTS.map((s, i) => (
            <div key={s.label} className={`wiz-dot ${i === activeDot ? 'active' : ''} ${i < activeDot ? 'done' : ''}`}>
              <span className="wd-ball">{i < activeDot ? <Icon name="check" size={10} /> : i + 1}</span>
              <span className="wd-label">{s.label}</span>
              {i < STEP_DOTS.length - 1 && <span className="wd-bar" />}
            </div>
          ))}
        </div>

        {step === 'setup' && (
          <div className="wiz-body">
            <div className="wiz-title">
              <Icon name="print" size={20} />
              双面打印 · {modeName}
            </div>
            <p className="wiz-desc">
              共 <b>{sheetsCount}</b> 张纸：先打正面 {fronts} 张，翻面后再打反面 {backs} 张。向导会自动处理正反面顺序，无需在打印对话框里做任何设置。
            </p>

            <div className="wiz-field">
              <label>使用打印机</label>
              {printers.length > 0 ? (
                <select value={printer} onChange={(e) => { setPrinter(e.target.value); update({ printerName: e.target.value }) }}>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.description || p.name}
                      {p.isDefault ? '（默认）' : ''}
                      {p.status !== 0 ? '（离线）' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="wiz-noprinter">
                  <Icon name="alert" size={14} />
                  未检测到打印机，点击开始后将打开系统打印对话框
                </div>
              )}
            </div>

            {settings.copies > 1 && (
              <p className="wiz-note">
                打印 {settings.copies} 份：将先连续打完全部正面，翻面后连续打完反面，请按份数顺序理齐纸张。
              </p>
            )}
            {errText && <p className="wiz-error"><Icon name="alert" size={13} /> {errText}</p>}

            <div className="wiz-actions">
              <button className="wiz-btn primary" onClick={() => void startFront()}>
                <Icon name="print" size={15} />
                {singleFace ? '开始打印（单面）' : `开始打印正面（${fronts} 张）`}
              </button>
              <button className="wiz-btn ghost" onClick={onDone}>
                先不打印
              </button>
            </div>
          </div>
        )}

        {step === 'front' && (
          <div className="wiz-body center">
            <div className="wiz-spinner" />
            <div className="wiz-title">正在打印正面…</div>
            <p className="wiz-desc">已发送 {fronts} 张到打印机，请等待打印机完全出纸。</p>
          </div>
        )}

        {step === 'flip' && (
          <div className="wiz-body">
            <div className="wiz-title amber">
              <Icon name="swap" size={19} />
              打印完成，请翻面
            </div>
            <div className="flip-row">
              <FlipAnimation />
              <ol className="flip-steps">
                <li>等打印机完全出纸，取出整叠纸</li>
                <li><b>保持顺序不变</b>，整叠一起翻面（像翻书一样）</li>
                <li>放回进纸盒，点击下方按钮继续</li>
              </ol>
            </div>

            <div className="wiz-field">
              <label>你的打印机出纸时，打印面朝哪个方向？</label>
              <div className="face-grid">
                <button
                  className={`face-card ${settings.duplexOutputFace === 'down' ? 'active' : ''}`}
                  onClick={() => update({ duplexOutputFace: 'down' })}
                >
                  <FaceGlyph down />
                  <b>打印面朝下</b>
                  <span>激光打印机常见，反面将自动按逆序打印</span>
                </button>
                <button
                  className={`face-card ${settings.duplexOutputFace === 'up' ? 'active' : ''}`}
                  onClick={() => update({ duplexOutputFace: 'up' })}
                >
                  <FaceGlyph down={false} />
                  <b>打印面朝上</b>
                  <span>喷墨后进纸常见，反面将自动按正序打印</span>
                </button>
              </div>
            </div>

            <div className="wiz-actions">
              <button className="wiz-btn primary" onClick={() => void startBack()}>
                <Icon name="print" size={15} />
                已翻面，打印反面（{backs} 张）
              </button>
              <button className="wiz-btn ghost" onClick={() => void reprintFront()}>
                重新打印正面
              </button>
              <button className="wiz-btn ghost" onClick={() => { void toast('info', '已跳过反面'); onDone() }}>
                跳过反面
              </button>
            </div>
          </div>
        )}

        {step === 'back' && (
          <div className="wiz-body center">
            <div className="wiz-spinner" />
            <div className="wiz-title">正在打印反面…</div>
            <p className="wiz-desc">已发送 {backs} 张，顺序已按出纸方向自动调整。</p>
          </div>
        )}

        {step === 'done' && (
          <div className="wiz-body center">
            <div className="wiz-done">
              <Icon name="checkCircle" size={42} />
            </div>
            <div className="wiz-title">打印完成！</div>
            <p className="wiz-desc">
              {mode === 'booklet' || (mode === 'exam' && settings.examStyle === 'fold')
                ? '按纸张顺序叠放，沿中缝对折用订书钉装订即可。'
                : mode === 'book'
                  ? '理齐纸张后打孔或胶装即可成书。'
                  : '理齐纸张即可。'}
            </p>
            <p className="wiz-note">如果反面打错了，可以在预览里重新走一遍向导，只补打需要的部分。</p>

            {!singleFace && (
              <div className="wiz-field">
                <label>卡纸或某一张打坏了？补打</label>
                <div className="reprint-row">
                  <span>第</span>
                  <input
                    type="number"
                    min={1}
                    max={sheetsCount}
                    value={reprintNo}
                    onChange={(e) => setReprintNo(Math.min(sheetsCount, Math.max(1, Number(e.target.value) || 1)))}
                  />
                  <span>张纸的</span>
                  <div className="seg" style={{ width: 150 }}>
                    <button className={reprintSide === 'front' ? 'active' : ''} onClick={() => setReprintSide('front')}>
                      正面
                    </button>
                    <button className={reprintSide === 'back' ? 'active' : ''} onClick={() => setReprintSide('back')}>
                      反面
                    </button>
                  </div>
                  <button
                    className="wiz-btn ghost"
                    disabled={reprinting}
                    onClick={async () => {
                      setReprinting(true)
                      try {
                        await onReprint(reprintNo, reprintSide)
                      } finally {
                        setReprinting(false)
                      }
                    }}
                  >
                    {reprinting ? '正在发送…' : '补打'}
                  </button>
                </div>
              </div>
            )}

            <div className="wiz-actions">
              <button className="wiz-btn primary" onClick={onDone}>
                好了，关闭向导
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** 出纸方向小图标：一张纸 + 箭头 + 打印面朝向 */
function FaceGlyph({ down }: { down: boolean }) {
  return (
    <svg width="54" height="44" viewBox="0 0 54 44" fill="none" aria-hidden>
      <rect x="8" y={down ? 8 : 26} width="24" height="10" rx="1.5" fill="currentColor" opacity="0.28" />
      <rect x="8" y={down ? 20 : 12} width="24" height="10" rx="1.5" fill="currentColor" opacity="0.55" />
      <path d="M42 34 46 30M46 30l-4-4M46 30H30" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform={down ? 'rotate(180 38 30)' : undefined} />
      <text x="8" y={down ? 42 : 8} fontSize="7" fill="currentColor" opacity="0.8">
        {down ? '打印面朝下' : '打印面朝上'}
      </text>
    </svg>
  )
}
