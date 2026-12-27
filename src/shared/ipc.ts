/** 全应用 IPC 通道常量（主进程 / 预加载 / 渲染进程唯一事实源） */
export const IPC = {
  // 窗口控制
  WIN_MINIMIZE: 'win:minimize',
  WIN_MAXIMIZE: 'win:maximize',
  WIN_CLOSE: 'win:close',
  WIN_IS_MAXIMIZED: 'win:isMaximized',
  WIN_STATE: 'win:state',
  WIN_FULLSCREEN: 'win:fullscreen',
  APP_MENU_ACTION: 'app:menuAction',

  // 文件与启动队列
  DIALOG_OPEN_FILES: 'dialog:openFiles',
  FILE_READ: 'file:read',
  FILE_AUTHORIZE_DROP: 'file:authorizeDrop',
  APP_TAKE_OPEN_FILES: 'app:takeOpenFiles',
  APP_OPEN_FILES: 'app:openFiles',

  // 文档转换
  CONVERT_TO_PDF_BUFFER: 'convert:toPdfBuffer',

  // 打印与导出
  PRINTERS_LIST: 'printers:list',
  PRINT_STAGE_IMAGES: 'print:stageImages',
  PRINT_RELEASE_STAGE: 'print:releaseStage',
  PRINT_SHEETS: 'print:sheets',
  PRINT_EXPORT_RASTER_PDF: 'print:exportRasterPdf',
  EXPORT_SAVE_PDF: 'export:savePdf',
  PRINT_WINDOW_RENDER: 'print-window:render',
  PRINT_WINDOW_READY: 'print-window:ready',

  // 扫描仪
  SCAN_LIST_DEVICES: 'scan:listDevices',
  SCAN_ACQUIRE: 'scan:acquire',
  SCAN_READ_PAGE: 'scan:readPage',
  SCAN_RELEASE_JOB: 'scan:releaseJob',
  SCAN_CANCEL: 'scan:cancel',

  // 设置与系统
  SETTINGS_LOAD: 'settings:load',
  SETTINGS_SAVE: 'settings:save',
  SHELL_OPEN_URL: 'shell:openUrl',
  UPDATE_CHECK: 'update:check',
  APP_INFO: 'app:info'
} as const

export type AppMenuAction = 'undo' | 'redo' | 'selectAll'

interface FileReadResult {
  name: string
  path: string
  size: number
  data: Uint8Array
}

export interface ConverterInfo {
  word: boolean
  excel: boolean
  powerPoint: boolean
  wpsWriter: boolean
  wpsSpreadsheet: boolean
  wpsPresentation: boolean
  libreOffice: boolean
}

export interface PrinterInfo {
  name: string
  displayName: string
  description: string
}

interface PrintPlacementPayload {
  imageKey: string
  rotation: 0 | 90 | 180 | 270
  cellX: number
  cellY: number
  cellW: number
  cellH: number
  x: number
  y: number
  w: number
  h: number
  renderW: number
  renderH: number
}

export interface PrintStampPayload {
  text: string
  position: string
  boxX: number
  boxY: number
  boxW: number
  boxH: number
  marginMm: number
  sizePt: number
}

interface PrintSheetPayload {
  wmm: number
  hmm: number
  placements: PrintPlacementPayload[]
  stamps: PrintStampPayload[]
}

export interface PrintRenderPayload {
  wmm: number
  hmm: number
  grayscale: boolean
  /** 实体打印传 true 时由 webContents.print 控制纸型与方向，不输出冲突的 @page size；printToPDF 传 false */
  forPhysicalPrint?: boolean
  /** 分批落盘暂存 ID（大文档走 bp-job:// 协议按需读取，避免 128 MB Mojo IPC 上限） */
  stageId?: string
  /** 小型或直传场景的内联 JPEG 字节映射（与 stageId / imageUrls 二选一） */
  images?: Record<string, Uint8Array>
  /** 由主进程生成的打印窗口专用只读资源 URL（bp-job://print/...） */
  imageUrls?: Record<string, string>
  sheets: PrintSheetPayload[]
}

export interface PrintSheetsOptions {
  payload: PrintRenderPayload
  silent: boolean
  deviceName?: string
  copies?: number
}

export interface PrintResult {
  success: boolean
  reason?: string
}

interface ExportResult {
  canceled: boolean
  path?: string
}

export interface UpdateCheckResult {
  ok: boolean
  message?: string
  current: string
  latest?: string
  hasUpdate?: boolean
  url?: string
}

interface AppInfo {
  version: string
  platform: string
}

export interface PrintRenderMessage {
  jobId: string
  payload: PrintRenderPayload
}

export type ScanColorMode = 'color' | 'gray' | 'bw'
export type ScanPaperSource = 'flatbed' | 'feeder'
export type ScanDpi = 150 | 200 | 300 | 600
export type ScanEnhancePreset = 'original' | 'color-doc' | 'bw-doc'

export interface ScannerDevice {
  id: string
  name: string
  manufacturer?: string
  hasFeeder?: boolean
}

export interface ScanDevicesResult {
  ok: boolean
  backend: 'wia' | 'sane' | 'unsupported'
  devices: ScannerDevice[]
  message?: string
}

export interface ScanAcquireOptions {
  deviceId: string
  dpi: ScanDpi
  colorMode: ScanColorMode
  source: ScanPaperSource
  useSystemDialog?: boolean
}

export interface ScanPageData {
  name: string
  mime: string
  data: Uint8Array
  /** 从 PNG pHYs 块读取到的实际物理 DPI（若存在） */
  dpi?: number
}

export interface ScanPageMeta {
  name: string
  mime: string
  size: number
  /** 从 PNG pHYs 块读取到的实际物理 DPI（若存在） */
  dpi?: number
}

export interface ScanAcquireResult {
  ok: boolean
  canceled?: boolean
  /** 扫描结果暂存任务 ID；配合 scanReadPage 逐页读取，避免多页无损 PNG 触顶 128 MB IPC 上限 */
  jobId?: string
  pageMeta?: ScanPageMeta[]
  pages: ScanPageData[]
  message?: string
}

/** 预加载通过 contextBridge 暴露给主渲染进程的完整 API 契约 */
export interface AppApi {
  /** 同步平台标识，避免首帧闪烁错误窗口按钮 */
  readonly platform: string

  // 窗口控制
  minimize(): void
  toggleMaximize(): void
  close(): void
  isMaximized(): Promise<boolean>
  onWindowState(cb: (maximized: boolean) => void): () => void
  onFullscreenChange(cb: (fullscreen: boolean) => void): () => void
  onMenuAction(cb: (action: AppMenuAction) => void): () => void

  // 文档
  openFiles(): Promise<string[]>
  pathForFile(file: File): string
  readFile(path: string): Promise<FileReadResult>
  convertToPdfBuffer(name: string, data: Uint8Array): Promise<Uint8Array>
  onOpenFiles(cb: (paths: string[]) => void): () => void
  takeOpenFiles(): Promise<string[]>

  // 打印与导出
  listPrinters(): Promise<PrinterInfo[]>
  stagePrintImages(stageId: string, images: Record<string, Uint8Array>): Promise<void>
  releasePrintStage(stageId: string): Promise<void>
  printSheets(options: PrintSheetsOptions): Promise<PrintResult>
  exportRasterPdf(suggestedName: string, payload: PrintRenderPayload): Promise<ExportResult>
  exportSavePdf(suggestedName: string, bytes: Uint8Array): Promise<ExportResult>

  // 扫描仪
  listScanners(): Promise<ScanDevicesResult>
  scanAcquire(options: ScanAcquireOptions): Promise<ScanAcquireResult>
  scanReadPage(jobId: string, index: number): Promise<ScanPageData | null>
  scanReleaseJob(jobId: string): Promise<void>
  scanCancel(): Promise<boolean>

  // 设置
  loadSettings(): Promise<unknown>
  saveSettings(settings: unknown): Promise<boolean>

  // 系统
  openUrl(url: string): Promise<void>
  checkForUpdates(): Promise<UpdateCheckResult>
  appInfo(): Promise<AppInfo>
}

/** 独立隐藏打印窗口专用极简 API 契约（最小权限原则） */
export interface PrintWindowApi {
  onPrintRender(cb: (msg: PrintRenderMessage) => void): () => void
  notifyPrintReady(jobId: string, errMsg?: string): void
}
