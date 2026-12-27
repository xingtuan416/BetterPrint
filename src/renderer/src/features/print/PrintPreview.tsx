import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../components/Icons'
import { makeCalibrationPage } from '../../engine/calibration'
import { buildSheets, effectivePaperOrientation, MODE_NAMES, paperSizeMm, resolveRangePages } from '../../engine/layout'
import { computeSheetStamps, stampCssStyle } from '../../engine/pagenum'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import type { PageItem, PrintSettings, Sheet } from '../../types'
import { DuplexWizard } from './DuplexWizard'
import {
  getDuplexFlipHint,
  getPhysicalSheetCount,
  pickBatchSheets,
  stageAndSerializeForPrintWindow,
  type PrintBatch
} from './printRules'

const MM_PX = 96 / 25.4

interface DuplexJobSnapshot {
  sheets: Sheet[]
  rangePages: PageItem[]
  rangeIndex: Map<string, number>
  settings: PrintSettings
  W: number
  H: number
}

function sanitizeExportBaseName(raw: string): string {
  const withoutExt = raw.replace(/\.[^.]+$/, '')
  let cleaned = ''
  for (const ch of withoutExt) {
    const code = ch.charCodeAt(0)
    cleaned += code < 0x20 || '<>:"/\\|?*'.includes(ch) ? '-' : ch
  }
  return cleaned.trim() || 'BetterPrint'
}

/** 打印预览浮层：预览 imposition 结果，并通过主进程独立隐藏窗口执行打印与导出 */
export function PrintPreview() {
  const open = useUiStore((s) => s.printPreviewOpen)
  const close = useUiStore((s) => s.closePrintPreview)
  const wizardOpen = useUiStore((s) => s.wizardOpen)
  const setWizardOpen = useUiStore((s) => s.setWizardOpen)
  const busy = useUiStore((s) => s.printBusy)
  const setPrintBusy = useUiStore((s) => s.setPrintBusy)
  const settings = useUiStore((s) => s.printSettings)
  const toast = useUiStore((s) => s.toast)
  const pages = useDocStore((s) => s.pages)
  const selectedIds = useDocStore((s) => s.selectedIds)

  const [zoom, setZoom] = useState(72)
  const wizardSnapshotRef = useRef<DuplexJobSnapshot | null>(null)

  const eff = effectivePaperOrientation(settings)
  const { w: W, h: H } = paperSizeMm(eff.paper, eff.orientation)
  const rangePages = useMemo(() => resolveRangePages(pages, settings, selectedIds), [pages, settings, selectedIds])
  const sheets = useMemo(() => buildSheets(pages, settings, selectedIds), [pages, settings, selectedIds])
  const rangeIndex = useMemo(() => new Map(rangePages.map((p, i) => [p.id, i + 1])), [rangePages])

  // 当任务被清空导致无纸面时自动关闭预览
  useEffect(() => {
    if (open && sheets.length === 0) {
      wizardSnapshotRef.current = null
      close()
    }
  }, [open, sheets.length, close])

  if (!open || sheets.length === 0) return null

  const duplexHint = getDuplexFlipHint(settings)

  const captureWizardSnapshot = (): void => {
    wizardSnapshotRef.current = {
      sheets,
      rangePages,
      rangeIndex,
      settings,
      W,
      H
    }
  }

  const closeWizard = (): void => {
    wizardSnapshotRef.current = null
    setWizardOpen(false)
  }

  const printBatch = async (
    batch: PrintBatch,
    reverse = false,
    sheetIndex?: number,
    opts?: { deviceName?: string; silent?: boolean; copiesOverride?: number; useWizardSnapshot?: boolean }
  ): Promise<void> => {
    if (useUiStore.getState().printBusy) throw new Error('打印任务正在发送，请稍候')
    setPrintBusy(true)
    let stageId: string | undefined
    try {
      const snap = opts?.useWizardSnapshot ? wizardSnapshotRef.current : null
      const activeSheets = snap ? snap.sheets : sheets
      const activeRangePages = snap ? snap.rangePages : rangePages
      const activeRangeIndex = snap ? snap.rangeIndex : rangeIndex
      const activeSettings = snap ? snap.settings : settings
      const activeW = snap ? snap.W : W
      const activeH = snap ? snap.H : H

      const requestedCopies = opts?.copiesOverride ?? activeSettings.copies
      const isManualDuplexPass = batch === 'front' || batch === 'back'
      const targetSheets = pickBatchSheets(
        activeSheets,
        batch,
        reverse,
        sheetIndex,
        isManualDuplexPass ? requestedCopies : 1
      )
      const printerCopies = batch === 'single' ? 1 : isManualDuplexPass ? 1 : requestedCopies
      const useSilent = opts?.silent !== undefined ? opts.silent : Boolean(opts?.deviceName)
      const targetDevice = useSilent ? opts?.deviceName || undefined : undefined

      const payload = await stageAndSerializeForPrintWindow(
        targetSheets,
        activeW,
        activeH,
        activeRangeIndex,
        activeRangePages.length,
        activeSheets.length,
        activeSettings
      )
      stageId = payload.stageId
      const res = await window.api.printSheets({
        payload,
        silent: useSilent,
        deviceName: targetDevice,
        copies: printerCopies
      })
      stageId = undefined
      if (!res.success) {
        if (res.reason === 'cancelled') throw new Error('CANCELLED')
        throw new Error(res.reason || '打印任务发送失败')
      }
    } finally {
      if (stageId) void window.api.releasePrintStage(stageId).catch(() => {})
      setPrintBusy(false)
    }
  }

  const printCalibrationPage = async (n: 1 | 2, deviceName?: string): Promise<boolean> => {
    if (useUiStore.getState().printBusy) throw new Error('打印任务正在发送，请稍候')
    setPrintBusy(true)
    let pg: PageItem | null = null
    let stageId: string | undefined
    try {
      pg = await makeCalibrationPage(n, eff.paper, eff.orientation)
      const sheet: Sheet = {
        index: 0,
        wmm: pg.wmm,
        hmm: pg.hmm,
        placements: [
          {
            page: pg,
            rotation: 0,
            cellX: 0,
            cellY: 0,
            cellW: pg.wmm,
            cellH: pg.hmm,
            x: 0,
            y: 0,
            w: pg.wmm,
            h: pg.hmm,
            renderW: pg.wmm,
            renderH: pg.hmm
          }
        ]
      }
      const useSilent = Boolean(deviceName)
      const payload = await stageAndSerializeForPrintWindow(
        [sheet],
        pg.wmm,
        pg.hmm,
        rangeIndex,
        1,
        1,
        { ...settings, grayscale: false },
        false
      )
      stageId = payload.stageId
      const res = await window.api.printSheets({
        payload,
        silent: useSilent,
        deviceName: useSilent ? deviceName : undefined,
        copies: 1
      })
      stageId = undefined
      if (!res.success) {
        if (res.reason === 'cancelled') return false
        throw new Error(res.reason || '校准页发送失败')
      }
      return true
    } finally {
      if (stageId) void window.api.releasePrintStage(stageId).catch(() => {})
      if (pg) URL.revokeObjectURL(pg.url)
      setPrintBusy(false)
    }
  }

  const printSingleSheet = async (n: number, side: 'front' | 'back', deviceName?: string): Promise<void> => {
    const activeSheets = wizardSnapshotRef.current?.sheets ?? sheets
    const physicalSheets = getPhysicalSheetCount(activeSheets.length)
    const clamped = Math.min(Math.max(1, Math.trunc(n)), physicalSheets)
    const sheetIndex = (clamped - 1) * 2 + (side === 'back' ? 1 : 0)
    if (sheetIndex >= activeSheets.length) {
      toast('info', `第 ${clamped} 张纸的反面为空白，无需补打`)
      return
    }
    try {
      await printBatch('single', false, sheetIndex, {
        deviceName,
        silent: Boolean(deviceName),
        copiesOverride: 1,
        useWizardSnapshot: true
      })
      toast('success', `已发送补打：第 ${clamped} 张纸的${side === 'front' ? '正面' : '反面'}`)
    } catch (err) {
      const msg = (err as Error).message
      if (msg === 'CANCELLED') toast('info', '已取消补打')
      else toast('error', `补打失败：${msg}`)
    }
  }

  /** 「直接打印全部」始终弹出系统打印对话框，保障自动双面勾选与打印机切换始终可用 */
  const doDirectPrint = async (): Promise<void> => {
    try {
      await printBatch('all', false, undefined, { silent: false, deviceName: undefined })
      toast('success', '已发送到打印机')
    } catch (err) {
      const msg = (err as Error).message
      if (msg === 'CANCELLED') toast('info', '已取消打印')
      else toast('error', `打印失败：${msg}`)
    }
  }

  const doExport = async (): Promise<void> => {
    if (useUiStore.getState().printBusy) return
    setPrintBusy(true)
    const firstSource = useDocStore.getState().sources[0]?.name ?? 'BetterPrint'
    const suggested = `${sanitizeExportBaseName(firstSource)}-${MODE_NAMES[settings.mode]}.pdf`
    let stageId: string | undefined
    try {
      let bytes: Uint8Array | null = null
      if (!settings.grayscale) {
        try {
          // 按需懒加载 pdf-lib（~906 kB），避免首屏预加载
          const { exportVectorPdf } = await import('../../engine/vectorPdf')
          bytes = await exportVectorPdf(sheets, rangePages, settings)
        } catch (vecErr) {
          console.warn('矢量导出失败，回退位图导出：', vecErr)
          toast('info', '矢量导出不可用，已回退为位图导出')
        }
      }
      if (bytes) {
        const res = await window.api.exportSavePdf(suggested, bytes)
        if (res.canceled) toast('info', '已取消导出')
        else toast('success', `已导出矢量 PDF：${res.path}`)
      } else {
        const payload = await stageAndSerializeForPrintWindow(
          sheets,
          W,
          H,
          rangeIndex,
          rangePages.length,
          sheets.length,
          settings
        )
        stageId = payload.stageId
        const res = await window.api.exportRasterPdf(suggested, payload)
        stageId = undefined
        if (res.canceled) toast('info', '已取消导出')
        else toast('success', `已导出 PDF：${res.path}`)
      }
    } catch (err) {
      toast('error', `导出失败：${(err as Error).message}`)
    } finally {
      if (stageId) void window.api.releasePrintStage(stageId).catch(() => {})
      setPrintBusy(false)
    }
  }

  const scale = zoom / 100

  return (
    <div className="overlay print-overlay">
      {wizardOpen && (
        <DuplexWizard
          mode={settings.mode}
          modeName={MODE_NAMES[settings.mode]}
          sheetsCount={sheets.length}
          onCaptureSnapshot={captureWizardSnapshot}
          onPrintBatch={(batch, reverse, sheetIdx, opts) =>
            printBatch(batch, reverse, sheetIdx, {
              deviceName: opts?.deviceName,
              silent: Boolean(opts?.deviceName),
              useWizardSnapshot: true
            })
          }
          onReprint={printSingleSheet}
          onCalibration={printCalibrationPage}
          onDone={closeWizard}
          onBackToWorkspace={() => {
            closeWizard()
            close()
          }}
        />
      )}

      <div className="overlay-head">
        <button
          type="button"
          className="ob-btn ob-back"
          onClick={() => {
            closeWizard()
            close()
          }}
          disabled={busy}
          title="收起打印预览，返回工作台调整页面顺序或打印设置（Esc）"
        >
          <Icon name="chevronLeft" size={15} />
          返回调整页面
        </button>
        <span className="oh-sep" />
        <div className="oh-info">
          <div className="oh-title-row">
            <div className="oh-title">排版预览 · {MODE_NAMES[settings.mode]}</div>
            {sheets.length > 1 && duplexHint && (
              <span
                className="duplex-badge"
                title="仅使用打印机自带自动双面功能时需要勾选此项；若点右侧「手动双面向导」，打印机保持默认单面即可"
              >
                {duplexHint}
              </span>
            )}
          </div>
          <div className="oh-sub">
            {`${eff.paper} ${eff.orientation === 'portrait' ? '纵向' : '横向'}`}
            {' · '}
            共 {sheets.length} 面（{sheets.length === 1 ? '单面 1 张纸' : `双面需 ${getPhysicalSheetCount(sheets.length)} 张纸`}） · 含{' '}
            {sheets.reduce((n, s) => n + s.placements.filter((p) => p.page).length, 0)} 页内容
            {settings.copies > 1 && ` · ${settings.copies} 份`}
          </div>
        </div>
        <div className="spacer" />
        <div className="oh-zoom" title="仅缩放预览画面大小，不影响实际打印尺寸">
          <button
            type="button"
            className="oz-btn"
            onClick={() => setZoom(Math.max(30, zoom - 10))}
            title="缩小预览画面"
          >
            <Icon name="zoomOut" size={14} />
          </button>
          <input type="range" min={30} max={150} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          <span style={{ width: 36, textAlign: 'right' }}>{zoom}%</span>
          <button
            type="button"
            className="oz-btn"
            onClick={() => setZoom(Math.min(150, zoom + 10))}
            title="放大预览画面"
          >
            <Icon name="zoomIn" size={14} />
          </button>
        </div>
        <button
          type="button"
          className="ob-btn primary"
          onClick={() => setWizardOpen(true)}
          disabled={busy}
          title="分两步引导先印正面、手动翻面后再印反面，普通单面打印机也能准确打双面"
        >
          <Icon name="print" size={15} />
          {sheets.length === 1 ? '确认打印' : '手动双面向导'}
        </button>
        <button
          type="button"
          className="ob-btn"
          onClick={() => void doDirectPrint()}
          disabled={busy}
          title="打开系统打印对话框一次性打印全部排版面（适合单面打印或在系统打印框里勾选自动双面）"
        >
          <Icon name="print" size={15} />
          直接打印全部
        </button>
        <button
          type="button"
          className="ob-btn"
          onClick={() => void doExport()}
          disabled={busy}
          title="将当前排好版的页面另存为新的 PDF 文件，方便发给打印店或归档"
        >
          <Icon name="export" size={15} />
          导出排版 PDF
        </button>
      </div>

      <div className="preview-scroll">
        {sheets.map((sheet, i) => {
          const isBack = sheet.index % 2 === 1
          const physicalNo = Math.floor(i / 2) + 1
          return (
            <div key={sheet.index} className="sheet-wrap">
              <div className="sheet-label">
                <span>
                  第 {i + 1} / {sheets.length} 面
                </span>
                {sheets.length > 1 && (
                  <span className={`side-tag ${isBack ? 'back' : ''}`}>
                    第 {physicalNo} 张 · {isBack ? '背面' : '正面'}
                  </span>
                )}
                {sheet.placements.every((p) => !p.page) && <span className="blank-tag">空白页</span>}
              </div>
              <div className="sheet-scale" style={{ width: W * MM_PX * scale, height: H * MM_PX * scale }}>
                <div
                  className={settings.grayscale ? 'sheet grayscale' : 'sheet'}
                  style={{ width: `${W}mm`, height: `${H}mm`, transform: `scale(${scale})` }}
                >
                  {sheet.placements.map((pl) =>
                    pl.page ? (
                      <div
                        key={`${pl.page.id}-${pl.cellX}-${pl.cellY}`}
                        className="pg"
                        style={{
                          left: `${pl.cellX}mm`,
                          top: `${pl.cellY}mm`,
                          width: `${pl.cellW}mm`,
                          height: `${pl.cellH}mm`
                        }}
                      >
                        <img
                          src={pl.page.url}
                          alt=""
                          draggable={false}
                          style={{
                            width: `${pl.renderW}mm`,
                            height: `${pl.renderH}mm`,
                            left: `${pl.x + pl.w / 2 - pl.cellX}mm`,
                            top: `${pl.y + pl.h / 2 - pl.cellY}mm`,
                            transform: `translate(-50%, -50%) rotate(${pl.rotation}deg)`
                          }}
                        />
                      </div>
                    ) : null
                  )}
                  {computeSheetStamps(sheet, i, sheets.length, rangeIndex, rangePages.length, settings).map((st) => (
                    <span
                      key={`${st.position}-${st.boxX}-${st.boxY}-${st.text}`}
                      className="pagenum"
                      style={stampCssStyle(st, W, H)}
                    >
                      {st.text}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
