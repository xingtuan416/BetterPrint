import { useEffect, useState } from 'react'
import type { PrinterInfo } from '../../../../shared/ipc'
import { Icon } from '../../components/Icons'
import { useUiStore } from '../../stores/uiStore'
import type { PrintMode } from '../../types'
import { getAutoDuplexFlipEdge, getPhysicalSheetCount } from './printRules'
import { DoneStep, FlipStep, ProgressStep, SetupStep } from './wizard/WizardSteps'

export type WizStep = 'setup' | 'front' | 'flip' | 'back' | 'done'

interface DuplexWizardProps {
  mode: PrintMode
  modeName: string
  sheetsCount: number
  onCaptureSnapshot: () => void
  onPrintBatch: (
    batch: 'front' | 'back' | 'all',
    reverse?: boolean,
    sheetIndex?: number,
    opts?: { deviceName?: string }
  ) => Promise<void>
  onReprint: (n: number, side: 'front' | 'back', deviceName?: string) => Promise<void>
  onCalibration: (n: 1 | 2, deviceName?: string) => Promise<boolean>
  onDone: () => void
  onBackToWorkspace: () => void
}

const DUPLEX_STEP_DOTS: { key: WizStep[]; label: string }[] = [
  { key: ['setup', 'front'], label: '打印正面' },
  { key: ['flip'], label: '翻面放纸' },
  { key: ['back'], label: '打印反面' },
  { key: ['done'], label: '打印完成' }
]

const SINGLE_STEP_DOTS: { key: WizStep[]; label: string }[] = [
  { key: ['setup', 'front'], label: '确认打印' },
  { key: ['done'], label: '打印完成' }
]

/** 手动双面打印向导状态机 */
export function DuplexWizard({
  mode,
  modeName,
  sheetsCount,
  onCaptureSnapshot,
  onPrintBatch,
  onReprint,
  onCalibration,
  onDone,
  onBackToWorkspace
}: DuplexWizardProps) {
  const settings = useUiStore((s) => s.printSettings)
  const update = useUiStore((s) => s.updatePrint)
  const toast = useUiStore((s) => s.toast)

  const [step, setStep] = useState<WizStep>('setup')
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [loadingPrinters, setLoadingPrinters] = useState(true)
  const [printer, setPrinter] = useState<string>('')
  const [errText, setErrText] = useState<string | null>(null)
  const [calStage, setCalStage] = useState<0 | 1 | 2>(0)
  const [reprintNo, setReprintNo] = useState(1)
  const [reprintSide, setReprintSide] = useState<'front' | 'back'>('front')
  const [calibrating, setCalibrating] = useState(false)
  const [reprinting, setReprinting] = useState(false)
  // 锁存开始正面打印瞬间的纸面数与份数，防止翻面期间外部文件打开改变背面批次
  const [lockedCounts, setLockedCounts] = useState<{ sheetsCount: number; copies: number } | null>(null)

  const activeSheetsCount = lockedCounts ? lockedCounts.sheetsCount : sheetsCount
  const activeCopies = lockedCounts ? lockedCounts.copies : settings.copies
  const fronts = getPhysicalSheetCount(activeSheetsCount)
  const backs = Math.floor(activeSheetsCount / 2)
  const singleFace = activeSheetsCount < 2
  const printingNow = step === 'front' || step === 'back' || calibrating || reprinting
  const totalFrontPasses = fronts * activeCopies
  const totalBackPasses = activeCopies > 1 ? fronts * activeCopies : backs

  useEffect(() => {
    let active = true
    void window.api
      .listPrinters()
      .then((list) => {
        if (!active) return
        setPrinters(list)
        const currentSaved = useUiStore.getState().printSettings.printerName
        // 仅在本地向导状态选用匹配打印机，不自动覆盖持久化配置，避免影响「直接打印全部」
        const nextPrinter =
          currentSaved && list.some((p) => p.name === currentSaved) ? currentSaved : (list[0]?.name ?? '')
        setPrinter(nextPrinter)
      })
      .catch(() => {
        if (active) {
          setPrinters([])
          setPrinter('')
        }
      })
      .finally(() => {
        if (active) setLoadingPrinters(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Esc 仅在非打印/校准/补打期间关闭当前双面向导，保留底下的打印预览
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (!printingNow) onDone()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onDone, printingNow])

  const doPrint = async (batch: 'front' | 'back' | 'all', reverse = false): Promise<boolean> => {
    setErrText(null)
    try {
      await onPrintBatch(batch, reverse, undefined, { deviceName: printer })
      return true
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setErrText(
        msg === 'CANCELLED'
          ? '已取消本次打印'
          : msg
            ? `打印任务发送失败：${msg}`
            : '打印任务发送失败，请检查打印机连接后重试'
      )
      return false
    }
  }

  const startFront = async (): Promise<void> => {
    if (printingNow || loadingPrinters) return
    onCaptureSnapshot()
    setLockedCounts({ sheetsCount, copies: settings.copies })
    if (printer) update({ printerName: printer })
    setStep('front')
    if (sheetsCount < 2) {
      const ok = await doPrint('all')
      setStep(ok ? 'done' : 'setup')
      return
    }
    const ok = await doPrint('front')
    setStep(ok ? 'flip' : 'setup')
  }

  const startBack = async (): Promise<void> => {
    if (printingNow) return
    setStep('back')
    const ok = await doPrint('back', settings.duplexOutputFace === 'down')
    setStep(ok ? 'done' : 'flip')
  }

  const runCalibration = async (n: 1 | 2): Promise<void> => {
    if (printingNow) return
    setCalibrating(true)
    try {
      const sent = await onCalibration(n, printer)
      if (sent && n === 1) setCalStage(2)
      else if (!sent) toast('info', '已取消校准页打印')
    } catch (err) {
      toast('error', `校准页发送失败：${(err as Error).message}`)
    } finally {
      setCalibrating(false)
    }
  }

  const runReprint = async (): Promise<void> => {
    if (printingNow) return
    setReprinting(true)
    try {
      await onReprint(Math.min(Math.max(1, Math.trunc(reprintNo)), fronts), reprintSide, printer)
    } finally {
      setReprinting(false)
    }
  }

  const stepDots = singleFace ? SINGLE_STEP_DOTS : DUPLEX_STEP_DOTS
  const activeDot = stepDots.findIndex((s) => s.key.includes(step))

  return (
    <div className="wizard" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="手动双面打印向导">
      <div className="wiz-card">
        <button
          type="button"
          className="wiz-close"
          onClick={onDone}
          disabled={printingNow}
          title={printingNow ? '正在发送打印任务，请稍候' : '收起向导，返回排版预览（Esc）'}
        >
          <Icon name="close" size={14} />
        </button>

        <div className="wiz-steps">
          {stepDots.map((s, i) => {
            const isDone = i < activeDot || step === 'done'
            const isActive = i === activeDot && step !== 'done'
            return (
              <div key={s.label} className={`wiz-dot ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}>
                <span className="wd-ball">{isDone ? <Icon name="check" size={10} /> : i + 1}</span>
                <span className="wd-label">{s.label}</span>
                {i < stepDots.length - 1 && <span className="wd-bar" />}
              </div>
            )
          })}
        </div>

        {step === 'setup' && (
          <SetupStep
            modeName={modeName}
            sheetsCount={activeSheetsCount}
            fronts={fronts}
            backs={backs}
            singleFace={singleFace}
            autoFlipEdge={getAutoDuplexFlipEdge(settings) === 'short' ? '沿短边翻转' : '沿长边翻转'}
            printers={printers}
            loadingPrinters={loadingPrinters}
            printer={printer}
            copies={activeCopies}
            errText={errText}
            onSelectPrinter={(name) => {
              setPrinter(name)
              update({ printerName: name })
            }}
            onStartFront={() => void startFront()}
            onClose={onDone}
          />
        )}

        {step === 'front' && (
          <ProgressStep
            title={singleFace ? '正在发送到打印机…' : '正在发送正面打印任务…'}
            desc={`已发送 ${totalFrontPasses} 张到打印机，请等待打印机完全停止出纸。`}
          />
        )}

        {step === 'flip' && (
          <FlipStep
            sheetsCount={activeSheetsCount}
            fronts={fronts}
            backs={backs}
            copies={activeCopies}
            outputFace={settings.duplexOutputFace}
            calStage={calStage}
            calibrating={calibrating}
            errText={errText}
            onSetOutputFace={(face) => update({ duplexOutputFace: face })}
            onCalibrate={(n) => void runCalibration(n)}
            onStartBack={() => void startBack()}
            onReprintFront={() => void startFront()}
            onSkipBack={() => {
              toast('info', '已暂缓打印反面，返回预览')
              onDone()
            }}
          />
        )}

        {step === 'back' && (
          <ProgressStep
            title="正在发送反面打印任务…"
            desc={`已按出纸方向自动排好反面顺序，正在打印剩余 ${totalBackPasses} 面。`}
          />
        )}

        {step === 'done' && (
          <DoneStep
            mode={mode}
            examStyle={settings.examStyle}
            singleFace={singleFace}
            fronts={fronts}
            backs={backs}
            reprintNo={reprintNo}
            reprintSide={reprintSide}
            reprinting={reprinting}
            onChangeReprintNo={(next) => {
              const safe = Math.min(fronts, Math.max(1, Math.trunc(next)))
              setReprintNo(safe)
              if (safe === fronts && fronts > backs && reprintSide === 'back') setReprintSide('front')
            }}
            onChangeReprintSide={setReprintSide}
            onReprint={() => void runReprint()}
            onDone={onDone}
            onBackToWorkspace={onBackToWorkspace}
          />
        )}
      </div>
    </div>
  )
}
