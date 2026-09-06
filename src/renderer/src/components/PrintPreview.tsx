import { useEffect, useMemo, useRef, useState } from 'react'
import { DuplexWizard } from './DuplexWizard'
import { Icon } from './Icons'
import { buildSheets, effectivePaperOrientation, MODE_NAMES, paperSizeMm } from '../engine/layout'
import { formatPageNum, pageNumStyle } from '../engine/pagenum'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'
import type { Sheet } from '../types'

/** CSS 中 1mm 对应的 px（96DPI） */
const MM_PX = 96 / 25.4

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

type PrintBatch = 'front' | 'back' | 'all' | 'single'

/**
 * 打印预览浮层：预览 imposition 结果，并承载打印执行器。
 * 向导模式分批打印时，只渲染对应批次的纸张，保证打印输出与批次一致。
 */
export function PrintPreview() {
  const open = useUiStore((s) => s.printPreviewOpen)
  const close = useUiStore((s) => s.closePrintPreview)
  const wizardRequested = useUiStore((s) => s.wizardRequested)
  const settings = useUiStore((s) => s.printSettings)
  const toast = useUiStore((s) => s.toast)
  const pages = useDocStore((s) => s.pages)
  const selectedIds = useDocStore((s) => s.selectedIds)

  const [zoom, setZoom] = useState(72)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [printingBatch, setPrintingBatch] = useState<{
    batch: PrintBatch
    reverse: boolean
    /** batch = single 时的纸张下标（0 起） */
    sheetIndex?: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const printDoneOff = useRef<(() => void) | null>(null)

  const eff = effectivePaperOrientation(settings)
  const { w: W, h: H } = paperSizeMm(eff.paper, eff.orientation)

  const sheets = useMemo(() => buildSheets(pages, settings, selectedIds), [pages, settings, selectedIds])

  /** 页面 id → 文档顺序（用于页码编号） */
  const docIndex = useMemo(() => new Map(pages.map((p, i) => [p.id, i + 1])), [pages])

  /** 分批打印时实际渲染的纸张（正面=偶数序，反面=奇数序，可逆序；single=指定一张） */
  const visibleSheets = useMemo<Sheet[]>(() => {
    if (!printingBatch || printingBatch.batch === 'all') return sheets
    if (printingBatch.batch === 'single') {
      const idx = Math.min(Math.max(0, printingBatch.sheetIndex ?? 0), sheets.length - 1)
      return [sheets[idx]]
    }
    const picked = sheets.filter((_, i) => (printingBatch.batch === 'front' ? i % 2 === 0 : i % 2 === 1))
    return printingBatch.reverse ? [...picked].reverse() : picked
  }, [sheets, printingBatch])

  // 右栏「一键双面打印」进入时自动打开向导
  useEffect(() => {
    if (open && wizardRequested) {
      setWizardOpen(true)
      useUiStore.setState({ wizardRequested: false })
    }
  }, [open, wizardRequested])

  useEffect(
    () => () => {
      document.body.classList.remove('printing')
      printDoneOff.current?.()
    },
    []
  )

  if (!open || sheets.length === 0) return null

  const pn = settings.pageNumbers
  const duplexHint =
    settings.mode === 'booklet' || (settings.mode === 'exam' && settings.examStyle === 'fold')
      ? '双面打印：沿长边翻转'
      : settings.mode === 'book' || (settings.mode === 'exam' && settings.examStyle === 'compact')
        ? '双面打印：沿短边翻转'
        : ''

  /** 打印执行器：只渲染目标批次纸张后发送到打印机（无打印机时走系统对话框） */
  const printBatch = async (
    batch: PrintBatch,
    reverse = false,
    sheetIndex?: number
  ): Promise<void> => {
    setPrintingBatch({ batch, reverse, sheetIndex })
    document.body.classList.add('printing')
    await delay(500)
    try {
      if (settings.printerName) {
        await window.api.printSilent({ deviceName: settings.printerName, copies: settings.copies })
      } else {
        await window.api.print({ copies: settings.copies })
      }
      await delay(1600)
    } finally {
      document.body.classList.remove('printing')
      setPrintingBatch(null)
    }
  }

  /** 补打：第 n（1 起）张纸的正面 / 反面 */
  const printSingleSheet = async (n: number, side: 'front' | 'back'): Promise<void> => {
    const clamped = Math.min(Math.max(1, Math.round(n)), sheets.length)
    const sheetIndex = (clamped - 1) * 2 + (side === 'back' ? 1 : 0)
    await printBatch('single', false, Math.min(sheetIndex, sheets.length * 2 - 1))
    toast('success', `已发送补打：第 ${clamped} 张纸的${side === 'front' ? '正面' : '反面'}`)
  }

  const doExport = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    const firstSource = useDocStore.getState().sources[0]?.name ?? 'BetterPrint'
    const baseName = firstSource.replace(/\.[^.]+$/, '')
    const suggested = `${baseName}-${MODE_NAMES[settings.mode]}.pdf`
    document.body.classList.add('printing')
    await delay(400)
    try {
      const res = await window.api.exportPDF(suggested)
      if (res.canceled) toast('info', '已取消导出')
      else toast('success', `已导出 PDF：${res.path}`)
    } catch (err) {
      toast('error', `导出失败：${(err as Error).message}`)
    } finally {
      document.body.classList.remove('printing')
      setBusy(false)
    }
  }

  const scale = zoom / 100

  return (
    <div className="overlay print-overlay">
      <style>{`@page { size: ${W}mm ${H}mm; margin: 0; }`}</style>

      {wizardOpen && (
        <DuplexWizard
          mode={settings.mode}
          modeName={MODE_NAMES[settings.mode]}
          sheetsCount={sheets.length}
          onPrintBatch={printBatch}
          onReprint={printSingleSheet}
          onDone={() => setWizardOpen(false)}
        />
      )}

      <div className="overlay-head">
        <div>
          <div className="oh-title">打印预览 · {MODE_NAMES[settings.mode]}</div>
          <div className="oh-sub">
            {eff.paper === 'A3' && settings.mode === 'exam' ? 'A3 横向' : `${eff.paper} ${eff.orientation === 'portrait' ? '纵向' : '横向'}`}
            {' · '}{sheets.length} 张纸 · 共 {sheets.reduce((n, s) => n + s.placements.filter((p) => p.page).length, 0)} 页
            {duplexHint && ` · ${duplexHint}`}
            {settings.copies > 1 && ` · ${settings.copies} 份`}
          </div>
        </div>
        <div className="spacer" />
        <div className="oh-zoom">
          <button className="ob-btn" style={{ width: 30, padding: 0, justifyContent: 'center' }} onClick={() => setZoom(Math.max(30, zoom - 10))}>
            <Icon name="zoomOut" size={14} />
          </button>
          <input type="range" min={30} max={150} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          <span style={{ width: 38, textAlign: 'right' }}>{zoom}%</span>
          <button className="ob-btn" style={{ width: 30, padding: 0, justifyContent: 'center' }} onClick={() => setZoom(Math.min(150, zoom + 10))}>
            <Icon name="zoomIn" size={14} />
          </button>
        </div>
        <button className="ob-btn primary" onClick={() => setWizardOpen(true)} disabled={busy}>
          <Icon name="print" size={15} />
          双面打印向导
        </button>
        <button
          className="ob-btn"
          onClick={() => void printBatch('all')}
          disabled={busy}
          title={settings.printerName ? `直接打印全部到 ${settings.printerName}` : '打开系统打印对话框打印'}
        >
          <Icon name="print" size={15} />
          直接打印
        </button>
        <button className="ob-btn" onClick={() => void doExport()} disabled={busy}>
          <Icon name="export" size={15} />
          导出 PDF
        </button>
        <button className="ob-btn" onClick={close} disabled={busy}>
          <Icon name="close" size={15} />
          关闭
        </button>
      </div>

      <div className="preview-scroll" style={settings.grayscale ? { filter: 'grayscale(1)' } : undefined}>
        {visibleSheets.map((sheet, i) => (
          <div key={sheet.index}>
            <div className="sheet-label">
              第 {i + 1} 张 / 共 {visibleSheets.length} 张
              {duplexHint ? (sheet.index % 2 === 0 ? ' · 正面' : ' · 背面') : ''}
              {sheet.placements.every((p) => !p.page) ? '（空白页）' : ''}
            </div>
            <div className="sheet-scale" style={{ width: W * MM_PX * scale, height: H * MM_PX * scale }}>
              <div className="sheet" style={{ width: `${W}mm`, height: `${H}mm`, transform: `scale(${scale})` }}>
                {sheet.placements.map((pl, j) =>
                  pl.page ? (
                    <div
                      key={j}
                      className="pg"
                      style={{ left: `${pl.x}mm`, top: `${pl.y}mm`, width: `${pl.w}mm`, height: `${pl.h}mm` }}
                    >
                      <img
                        src={pl.page.url}
                        alt=""
                        draggable={false}
                        style={{
                          width: `${pl.renderW}mm`,
                          height: `${pl.renderH}mm`,
                          left: '50%',
                          top: '50%',
                          transform: `translate(-50%, -50%) rotate(${pl.rotation}deg)`
                        }}
                      />
                    </div>
                  ) : null
                )}
                {pn.enabled &&
                  sheet.placements.map((pl, j) => {
                    if (!pl.page) return null
                    const n = (docIndex.get(pl.page.id) ?? 1) + pn.start - 1
                    return (
                      <span
                        key={`n${j}`}
                        className="pagenum"
                        style={{ ...pageNumStyle(pn.position, Math.min(6, settings.margin)), fontSize: `${pn.size}pt` }}
                      >
                        {formatPageNum(pn.style, n, pages.length)}
                      </span>
                    )
                  })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
