import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type AppApi, type AppMenuAction } from '../shared/ipc'

const api: AppApi = {
  platform: process.platform,

  // 窗口控制
  minimize: () => ipcRenderer.send(IPC.WIN_MINIMIZE),
  toggleMaximize: () => ipcRenderer.send(IPC.WIN_MAXIMIZE),
  close: () => ipcRenderer.send(IPC.WIN_CLOSE),
  isMaximized: () => ipcRenderer.invoke(IPC.WIN_IS_MAXIMIZED),
  onWindowState: (cb) => {
    const listener = (_e: unknown, maximized: boolean): void => cb(maximized)
    ipcRenderer.on(IPC.WIN_STATE, listener)
    return () => ipcRenderer.removeListener(IPC.WIN_STATE, listener)
  },
  onFullscreenChange: (cb) => {
    const listener = (_e: unknown, fullscreen: boolean): void => cb(fullscreen)
    ipcRenderer.on(IPC.WIN_FULLSCREEN, listener)
    return () => ipcRenderer.removeListener(IPC.WIN_FULLSCREEN, listener)
  },
  onMenuAction: (cb) => {
    const listener = (_e: unknown, action: AppMenuAction): void => cb(action)
    ipcRenderer.on(IPC.APP_MENU_ACTION, listener)
    return () => ipcRenderer.removeListener(IPC.APP_MENU_ACTION, listener)
  },

  // 文档
  openFiles: () => ipcRenderer.invoke(IPC.DIALOG_OPEN_FILES),
  pathForFile: (file) => {
    try {
      const p = webUtils.getPathForFile(file)
      if (p) ipcRenderer.send(IPC.FILE_AUTHORIZE_DROP, p)
      return p
    } catch {
      return ''
    }
  },
  readFile: (path) => ipcRenderer.invoke(IPC.FILE_READ, path),
  convertToPdfBuffer: (name, data) => ipcRenderer.invoke(IPC.CONVERT_TO_PDF_BUFFER, name, data),
  takeOpenFiles: () => ipcRenderer.invoke(IPC.APP_TAKE_OPEN_FILES),
  onOpenFiles: (cb) => {
    const listener = (_e: unknown, paths: string[]): void => cb(paths)
    ipcRenderer.on(IPC.APP_OPEN_FILES, listener)
    return () => ipcRenderer.removeListener(IPC.APP_OPEN_FILES, listener)
  },

  // 打印与导出
  listPrinters: () => ipcRenderer.invoke(IPC.PRINTERS_LIST),
  stagePrintImages: (stageId, images) => ipcRenderer.invoke(IPC.PRINT_STAGE_IMAGES, stageId, images),
  releasePrintStage: (stageId) => ipcRenderer.invoke(IPC.PRINT_RELEASE_STAGE, stageId),
  printSheets: (options) => ipcRenderer.invoke(IPC.PRINT_SHEETS, options),
  exportRasterPdf: (suggestedName, payload) =>
    ipcRenderer.invoke(IPC.PRINT_EXPORT_RASTER_PDF, suggestedName, payload),
  exportSavePdf: (suggestedName, bytes) => ipcRenderer.invoke(IPC.EXPORT_SAVE_PDF, suggestedName, bytes),

  // 扫描仪
  listScanners: () => ipcRenderer.invoke(IPC.SCAN_LIST_DEVICES),
  scanAcquire: (options) => ipcRenderer.invoke(IPC.SCAN_ACQUIRE, options),
  scanReadPage: (jobId, index) => ipcRenderer.invoke(IPC.SCAN_READ_PAGE, jobId, index),
  scanReleaseJob: (jobId) => ipcRenderer.invoke(IPC.SCAN_RELEASE_JOB, jobId),
  scanCancel: () => ipcRenderer.invoke(IPC.SCAN_CANCEL),

  // 设置
  loadSettings: () => ipcRenderer.invoke(IPC.SETTINGS_LOAD),
  saveSettings: (settings) => ipcRenderer.invoke(IPC.SETTINGS_SAVE, settings),

  // 系统
  openUrl: (url) => ipcRenderer.invoke(IPC.SHELL_OPEN_URL, url),
  checkForUpdates: () => ipcRenderer.invoke(IPC.UPDATE_CHECK),
  appInfo: () => ipcRenderer.invoke(IPC.APP_INFO)
}

contextBridge.exposeInMainWorld('api', api)
