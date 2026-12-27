import { BrowserWindow, ipcMain } from 'electron'
import path from 'node:path'
import { IPC, type PrintRenderPayload, type PrintResult, type PrintSheetsOptions } from '../../shared/ipc'
import { buildStagedImageUrls, PROD_APP_ORIGIN, releasePrintStage } from '../protocol'
import { applyWindowSecurity, getDevRendererUrl } from '../security'

let jobSeq = 1
const RENDER_TIMEOUT_MS = 45_000
const MIN_DIM_MM = 10
const MAX_DIM_MM = 5000

function isValidDim(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= MIN_DIM_MM && v <= MAX_DIM_MM
}

/** 运行时校验打印渲染载荷，杜绝 NaN 尺寸穿透与 CSS 注入 */
export function validatePrintPayload(raw: unknown): PrintRenderPayload {
  if (!raw || typeof raw !== 'object') throw new Error('无效的打印载荷')
  const p = raw as PrintRenderPayload
  if (!isValidDim(p.wmm) || !isValidDim(p.hmm)) throw new Error('无效的打印纸张尺寸')
  if (!Array.isArray(p.sheets) || p.sheets.length === 0) throw new Error('没有可打印的页面')
  for (const s of p.sheets) {
    if (!s || typeof s !== 'object' || !isValidDim(s.wmm) || !isValidDim(s.hmm)) {
      throw new Error('打印载荷包含非法纸面尺寸')
    }
    if (!Array.isArray(s.placements) || !Array.isArray(s.stamps)) {
      throw new Error('打印载荷纸面结构无效')
    }
  }
  return {
    wmm: p.wmm,
    hmm: p.hmm,
    grayscale: Boolean(p.grayscale),
    forPhysicalPrint: p.forPhysicalPrint,
    stageId: typeof p.stageId === 'string' && p.stageId ? p.stageId : undefined,
    images: p.images && typeof p.images === 'object' ? p.images : undefined,
    imageUrls: p.imageUrls && typeof p.imageUrls === 'object' ? p.imageUrls : undefined,
    sheets: p.sheets
  }
}

export function validatePrintSheetsOptions(raw: unknown): PrintSheetsOptions {
  if (!raw || typeof raw !== 'object') throw new Error('无效的打印参数')
  const o = raw as PrintSheetsOptions
  const payload = validatePrintPayload(o.payload)
  const rawCopies = typeof o.copies === 'number' && Number.isFinite(o.copies) ? Math.trunc(o.copies) : 1
  return {
    payload,
    silent: Boolean(o.silent),
    deviceName: typeof o.deviceName === 'string' && o.deviceName.trim() ? o.deviceName.trim() : undefined,
    copies: Math.max(1, Math.min(999, rawCopies))
  }
}

/** 根据物理尺寸（mm）匹配标准纸型名或精确微米尺寸，确保静默打印按正确纸盒与方向出纸 */
export function resolveElectronPageSize(
  wmm: number,
  hmm: number
): 'A4' | 'A3' | 'Letter' | { width: number; height: number } {
  const shortMm = Math.min(wmm, hmm)
  const longMm = Math.max(wmm, hmm)
  if (Math.abs(shortMm - 210) <= 1 && Math.abs(longMm - 297) <= 1) return 'A4'
  if (Math.abs(shortMm - 297) <= 1 && Math.abs(longMm - 420) <= 1) return 'A3'
  if (Math.abs(shortMm - 215.9) <= 1 && Math.abs(longMm - 279.4) <= 1) return 'Letter'
  return {
    width: Math.max(1000, Math.round(shortMm * 1000)),
    height: Math.max(1000, Math.round(longMm * 1000))
  }
}

/** 创建独立隐藏打印窗口并等待 print.html 完成渲染与图片解码 */
async function preparePrintWindow(
  parentWin: BrowserWindow | null,
  payload: PrintRenderPayload,
  forPhysicalPrint: boolean
): Promise<BrowserWindow> {
  const liveParent = parentWin && !parentWin.isDestroyed() ? parentWin : undefined
  const printWin = new BrowserWindow({
    show: false,
    parent: liveParent,
    width: 900,
    height: 1200,
    backgroundColor: '#ffffff',
    webPreferences: {
      // 独立极简 preload（仅暴露 onPrintRender / notifyPrintReady）
      preload: path.join(__dirname, '../preload/print.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
      // 禁用后台节流，避免隐藏窗口渲染管线被挂起
      backgroundThrottling: false
    }
  })

  applyWindowSecurity(printWin, true)

  try {
    const devUrl = getDevRendererUrl()
    if (devUrl) {
      await printWin.loadURL(`${devUrl.replace(/\/$/, '')}/print.html`)
    } else {
      await printWin.loadURL(`${PROD_APP_ORIGIN}/print.html`)
    }

    const renderPayload: PrintRenderPayload = payload.stageId
      ? {
          ...payload,
          forPhysicalPrint,
          images: undefined,
          imageUrls: buildStagedImageUrls(payload.stageId)
        }
      : { ...payload, forPhysicalPrint }

    const jobId = `job_${Date.now().toString(36)}_${jobSeq++}`
    await new Promise<void>((resolve, reject) => {
      const cleanup = (): void => {
        clearTimeout(timer)
        ipcMain.removeListener(IPC.PRINT_WINDOW_READY, onReady)
        printWin.removeListener('closed', onClosed)
        if (!printWin.isDestroyed()) {
          printWin.webContents.removeListener('render-process-gone', onGone)
        }
      }

      const timer = setTimeout(() => {
        cleanup()
        reject(new Error('打印页面渲染超时'))
      }, RENDER_TIMEOUT_MS)

      const onReady = (e: Electron.IpcMainEvent, readyId: string, errMsg?: string): void => {
        // 严格校验就绪事件确实来自当前 printWin
        if (e.sender !== printWin.webContents || readyId !== jobId) return
        cleanup()
        if (errMsg) reject(new Error(errMsg))
        else resolve()
      }

      const onClosed = (): void => {
        cleanup()
        reject(new Error('打印窗口已关闭'))
      }

      const onGone = (): void => {
        cleanup()
        reject(new Error('打印渲染进程意外退出'))
      }

      printWin.once('closed', onClosed)
      printWin.webContents.once('render-process-gone', onGone)
      ipcMain.on(IPC.PRINT_WINDOW_READY, onReady)
      printWin.webContents.send(IPC.PRINT_WINDOW_RENDER, { jobId, payload: renderPayload })
    })

    return printWin
  } catch (err) {
    if (!printWin.isDestroyed()) printWin.destroy()
    throw err
  }
}

/** 在独立隐藏窗口执行打印，显式传入纸张规格/方向/色彩并防护窗口异常退出导致的挂起 */
export async function printInHiddenWindow(
  parentWin: BrowserWindow | null,
  options: PrintSheetsOptions
): Promise<PrintResult> {
  const stageId = options.payload.stageId
  let printWin: BrowserWindow | null = null
  try {
    printWin = await preparePrintWindow(parentWin, options.payload, true)
    const win = printWin
    const { wmm, hmm, grayscale } = options.payload
    const landscape = wmm > hmm
    const pageSize = resolveElectronPageSize(wmm, hmm)

    return await new Promise<PrintResult>((resolve) => {
      let settled = false
      const done = (result: PrintResult): void => {
        if (settled) return
        settled = true
        win.removeListener('closed', onClosed)
        if (!win.isDestroyed()) {
          win.webContents.removeListener('render-process-gone', onGone)
        }
        resolve(result)
      }
      const onClosed = (): void => done({ success: false, reason: '打印窗口意外关闭' })
      const onGone = (): void => done({ success: false, reason: '打印进程异常退出' })

      win.once('closed', onClosed)
      win.webContents.once('render-process-gone', onGone)

      // macOS 非静默打印对话框需挂载于可见宿主，否则部分系统版本会无法弹出打印面板
      if (!options.silent && process.platform === 'darwin') {
        win.setOpacity(0)
        win.showInactive()
      }

      const copies = Math.max(1, Math.min(999, Math.trunc(options.copies ?? 1)))
      win.webContents.print(
        {
          silent: options.silent,
          printBackground: true,
          color: !grayscale,
          collate: true,
          landscape,
          pageSize,
          deviceName: options.deviceName || undefined,
          copies,
          margins: { marginType: 'none' }
        },
        (success, reason) => done({ success, reason: reason || undefined })
      )
    })
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy()
    if (stageId) await releasePrintStage(stageId)
  }
}

/** 在独立隐藏窗口执行 Chromium printToPDF（灰度导出或矢量导出回退） */
export async function exportPdfInHiddenWindow(
  parentWin: BrowserWindow | null,
  payload: PrintRenderPayload
): Promise<Buffer> {
  const stageId = payload.stageId
  let printWin: BrowserWindow | null = null
  try {
    printWin = await preparePrintWindow(parentWin, payload, false)
    return await printWin.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy()
    if (stageId) await releasePrintStage(stageId)
  }
}
