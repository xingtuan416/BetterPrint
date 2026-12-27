import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { open, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { EXCEL_EXTS, IMAGE_EXTS, OPEN_EXTS_SET, PPT_EXTS, SUPPORTED_EXTS, WORD_EXTS } from '../../shared/formats'
import { IPC, type PrintRenderPayload, type PrintSheetsOptions, type ScanAcquireOptions } from '../../shared/ipc'
import { takePendingOpenFiles } from '../openQueue'
import { releasePrintStage, stagePrintImages } from '../protocol'
import { authorizeFilePaths, isAuthorizedFilePath, isNetworkPath, sanitizeSaveFileName } from '../security'
import { convertToPdfBuffer } from '../services/convert'
import { exportPdfInHiddenWindow, printInHiddenWindow, validatePrintPayload, validatePrintSheetsOptions } from '../services/print'
import {
  cancelActiveScan,
  isKnownScannerDeviceId,
  listScanners,
  readScanJobPage,
  releaseScanJob,
  scanAcquire
} from '../services/scanner'
import { loadSettings, saveSettings } from '../services/settings'
import { checkForUpdates } from '../services/updater'

const MAX_FILE_READ_BYTES = 256 * 1024 * 1024 // 256 MB
const VALID_SCAN_DPI = new Set([150, 200, 300, 600])
const VALID_SCAN_COLOR = new Set(['color', 'gray', 'bw'])
const VALID_SCAN_SOURCE = new Set(['flatbed', 'feeder'])
const ALLOWED_GITHUB_REPO_PREFIX = '/xingtuan416/BetterPrint/'

function getLiveWin(getWin: () => BrowserWindow | null): BrowserWindow | null {
  const win = getWin()
  return win && !win.isDestroyed() ? win : null
}

/** 校验 IPC 调用来源确为主窗口主框架，阻断子帧或异常窗口越权调用 */
function assertMainSender(e: IpcMainEvent | IpcMainInvokeEvent, getWin: () => BrowserWindow | null): BrowserWindow {
  const win = getLiveWin(getWin)
  if (!win || e.sender !== win.webContents || e.senderFrame !== e.sender.mainFrame) {
    throw new Error('未授权的 IPC 调用来源')
  }
  return win
}

/** 通过已打开文件句柄执行原子检查与限额读取，消除 stat → readFile 之间的 TOCTOU 竞态与双倍内存拷贝 */
async function readAuthorizedLocalFile(filePath: string): Promise<{
  name: string
  path: string
  size: number
  data: Uint8Array
}> {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('无效的文件路径')
  if (isNetworkPath(filePath) || !path.isAbsolute(filePath)) throw new Error('不允许读取网络路径或相对路径')
  const ext = path.extname(filePath).toLowerCase()
  if (!OPEN_EXTS_SET.has(ext)) throw new Error(`不允许读取该文件类型：${ext || '(无扩展名)'}`)
  if (!isAuthorizedFilePath(filePath)) throw new Error('该文件路径未经用户交互授权读取')

  // 解析符号链接目标并重新校验网络路径与扩展名白名单
  const real = await realpath(filePath)
  if (isNetworkPath(real)) throw new Error('不允许读取指向网络共享的符号链接')
  const realExt = path.extname(real).toLowerCase()
  if (!OPEN_EXTS_SET.has(realExt)) throw new Error(`符号链接目标类型不在允许范围内：${realExt || '(无扩展名)'}`)

  const fh = await open(real, 'r')
  try {
    const info = await fh.stat()
    if (!info.isFile()) throw new Error('目标不是普通文件')
    if (info.size > MAX_FILE_READ_BYTES) {
      throw new Error(`文件体积超过限制（最大支持 ${Math.round(MAX_FILE_READ_BYTES / 1024 / 1024)} MB）`)
    }
    const buf = await fh.readFile()
    if (buf.byteLength > MAX_FILE_READ_BYTES) {
      throw new Error(`文件体积超过限制（最大支持 ${Math.round(MAX_FILE_READ_BYTES / 1024 / 1024)} MB）`)
    }
    return {
      name: path.basename(filePath),
      path: filePath,
      size: buf.byteLength,
      // 零拷贝 Uint8Array 视图，避免 256 MB 文件峰值翻倍
      data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    }
  } finally {
    await fh.close()
  }
}

export function registerIpc(getWin: () => BrowserWindow | null): void {
  // 窗口控制
  ipcMain.on(IPC.WIN_MINIMIZE, (e) => {
    try {
      assertMainSender(e, getWin).minimize()
    } catch {
      // ignore unauthorized
    }
  })
  ipcMain.on(IPC.WIN_MAXIMIZE, (e) => {
    try {
      const win = assertMainSender(e, getWin)
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    } catch {
      // ignore unauthorized
    }
  })
  ipcMain.on(IPC.WIN_CLOSE, (e) => {
    try {
      assertMainSender(e, getWin).close()
    } catch {
      // ignore unauthorized
    }
  })
  ipcMain.handle(IPC.WIN_IS_MAXIMIZED, (e) => assertMainSender(e, getWin).isMaximized())

  // 文件对话框、安全读取与启动队列
  ipcMain.handle(IPC.APP_TAKE_OPEN_FILES, (e) => {
    assertMainSender(e, getWin)
    return takePendingOpenFiles()
  })
  ipcMain.on(IPC.FILE_AUTHORIZE_DROP, (e, filePath: unknown) => {
    try {
      assertMainSender(e, getWin)
    } catch {
      return
    }
    if (typeof filePath === 'string' && filePath.trim() && !isNetworkPath(filePath) && path.isAbsolute(filePath)) {
      const ext = path.extname(filePath).toLowerCase()
      if (OPEN_EXTS_SET.has(ext)) authorizeFilePaths([filePath])
    }
  })

  ipcMain.handle(IPC.DIALOG_OPEN_FILES, async (e) => {
    const win = assertMainSender(e, getWin)
    const res = await dialog.showOpenDialog(win, {
      title: '导入文档',
      buttonLabel: '导入',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '支持的文档（PDF / Word / 表格 / 演示 / 图片）', extensions: [...SUPPORTED_EXTS] },
        { name: 'PDF 文档', extensions: ['pdf'] },
        { name: 'Word 文档', extensions: [...WORD_EXTS] },
        { name: '表格', extensions: [...EXCEL_EXTS] },
        { name: '演示文稿', extensions: [...PPT_EXTS] },
        { name: '图片', extensions: [...IMAGE_EXTS] }
      ]
    })
    if (res.canceled) return []
    authorizeFilePaths(res.filePaths)
    return res.filePaths
  })

  ipcMain.handle(IPC.FILE_READ, (e, filePath: string) => {
    assertMainSender(e, getWin)
    return readAuthorizedLocalFile(filePath)
  })

  // 文档转换
  ipcMain.handle(IPC.CONVERT_TO_PDF_BUFFER, (e, name: string, data: Uint8Array) => {
    assertMainSender(e, getWin)
    if (typeof name !== 'string' || !name.trim()) throw new Error('无效的文档名称')
    if (!(data instanceof Uint8Array)) throw new Error('无效的文档内容')
    if (data.byteLength > MAX_FILE_READ_BYTES) throw new Error('文档体积过大，超出转换限制')
    return convertToPdfBuffer(name, data)
  })

  // 打印与导出
  ipcMain.handle(IPC.PRINTERS_LIST, async (e) => {
    const win = assertMainSender(e, getWin)
    const list = await win.webContents.getPrintersAsync()
    return list.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      description: p.description ?? ''
    }))
  })

  ipcMain.handle(IPC.PRINT_STAGE_IMAGES, (e, stageId: string, images: Record<string, Uint8Array>) => {
    assertMainSender(e, getWin)
    return stagePrintImages(stageId, images)
  })

  ipcMain.handle(IPC.PRINT_RELEASE_STAGE, (e, stageId: string) => {
    assertMainSender(e, getWin)
    return releasePrintStage(stageId)
  })

  ipcMain.handle(IPC.PRINT_SHEETS, (e, options: PrintSheetsOptions) => {
    const win = assertMainSender(e, getWin)
    const validated = validatePrintSheetsOptions(options)
    return printInHiddenWindow(win, validated)
  })

  ipcMain.handle(IPC.PRINT_EXPORT_RASTER_PDF, async (e, suggestedName: string, payload: PrintRenderPayload) => {
    const win = assertMainSender(e, getWin)
    const validated = validatePrintPayload(payload)
    try {
      const res = await dialog.showSaveDialog(win, {
        title: '导出 PDF',
        defaultPath: sanitizeSaveFileName(suggestedName),
        filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
      })
      if (res.canceled || !res.filePath) {
        if (validated.stageId) await releasePrintStage(validated.stageId)
        return { canceled: true }
      }
      const liveWin = getLiveWin(getWin)
      const buf = await exportPdfInHiddenWindow(liveWin, validated)
      await writeFile(res.filePath, buf)
      return { canceled: false, path: res.filePath }
    } catch (err) {
      if (validated.stageId) await releasePrintStage(validated.stageId)
      throw err
    }
  })

  ipcMain.handle(IPC.EXPORT_SAVE_PDF, async (e, suggestedName: string, bytes: Uint8Array) => {
    const win = assertMainSender(e, getWin)
    if (!(bytes instanceof Uint8Array)) throw new Error('无效的 PDF 数据')
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_READ_BYTES) {
      throw new Error('导出的 PDF 数据体积超出允许范围')
    }
    const res = await dialog.showSaveDialog(win, {
      title: '导出 PDF（矢量）',
      defaultPath: sanitizeSaveFileName(suggestedName),
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
    })
    if (res.canceled || !res.filePath) return { canceled: true }
    // 直接传入 Uint8Array，避免 Buffer.from 整块内存拷贝
    await writeFile(res.filePath, bytes)
    return { canceled: false, path: res.filePath }
  })

  // 扫描仪
  ipcMain.handle(IPC.SCAN_LIST_DEVICES, (e) => {
    assertMainSender(e, getWin)
    return listScanners()
  })
  ipcMain.handle(IPC.SCAN_ACQUIRE, (e, options: ScanAcquireOptions) => {
    assertMainSender(e, getWin)
    if (!options || typeof options !== 'object') throw new Error('无效的扫描参数')
    if (!VALID_SCAN_DPI.has(options.dpi)) throw new Error('不支持的扫描 DPI 参数')
    if (!VALID_SCAN_COLOR.has(options.colorMode)) throw new Error('不支持的扫描色彩模式')
    if (!VALID_SCAN_SOURCE.has(options.source)) throw new Error('不支持的进纸方式')
    const rawId = typeof options.deviceId === 'string' ? options.deviceId.trim() : ''
    if (rawId && !isKnownScannerDeviceId(rawId)) {
      throw new Error('未识别的扫描仪设备，请先刷新设备列表')
    }
    const sanitized: ScanAcquireOptions = {
      deviceId: rawId,
      dpi: options.dpi,
      colorMode: options.colorMode,
      source: options.source,
      useSystemDialog: Boolean(options.useSystemDialog)
    }
    return scanAcquire(sanitized)
  })
  ipcMain.handle(IPC.SCAN_READ_PAGE, (e, jobId: string, index: number) => {
    assertMainSender(e, getWin)
    return readScanJobPage(jobId, index)
  })
  ipcMain.handle(IPC.SCAN_RELEASE_JOB, (e, jobId: string) => {
    assertMainSender(e, getWin)
    return releaseScanJob(jobId)
  })
  ipcMain.handle(IPC.SCAN_CANCEL, (e) => {
    assertMainSender(e, getWin)
    return cancelActiveScan()
  })

  // 设置与系统
  ipcMain.handle(IPC.SETTINGS_LOAD, (e) => {
    assertMainSender(e, getWin)
    return loadSettings()
  })
  ipcMain.handle(IPC.SETTINGS_SAVE, (e, settings: unknown) => {
    assertMainSender(e, getWin)
    return saveSettings(settings)
  })
  ipcMain.handle(IPC.SHELL_OPEN_URL, async (e, url: string) => {
    assertMainSender(e, getWin)
    if (typeof url !== 'string') return
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return
    }
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'github.com' &&
      parsed.pathname.startsWith(ALLOWED_GITHUB_REPO_PREFIX)
    ) {
      await shell.openExternal(parsed.href)
    }
  })
  ipcMain.handle(IPC.UPDATE_CHECK, (e) => {
    assertMainSender(e, getWin)
    return checkForUpdates()
  })
  ipcMain.handle(IPC.APP_INFO, (e) => {
    assertMainSender(e, getWin)
    return { version: app.getVersion(), platform: process.platform }
  })
}
