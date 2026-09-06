/// <reference types="vite/client" />

interface FileReadResult {
  name: string
  path: string
  size: number
  data: Uint8Array
}

interface ExportResult {
  canceled: boolean
  path?: string
}

interface AppApi {
  // 窗口控制
  minimize(): void
  toggleMaximize(): void
  close(): void
  isMaximized(): Promise<boolean>
  onWindowState(cb: (maximized: boolean) => void): () => void

  // 文件
  openFiles(): Promise<string[]>
  pathForFile(file: File): string
  readFile(path: string): Promise<FileReadResult>
  detectConverters(): Promise<{
    word: boolean
    excel: boolean
    powerPoint: boolean
    wpsWriter: boolean
    wpsSpreadsheet: boolean
    wpsPresentation: boolean
    libreOffice: boolean
  }>
  /** 转换任意可支持的 Office 文档为 PDF，返回 PDF 数据 */
  convertToPdfBuffer(name: string, data: Uint8Array): Promise<{ data: Uint8Array }>
  /** 系统以文件方式打开（双击/右键打开方式）时通知渲染进程 */
  onOpenFiles(cb: (paths: string[]) => void): () => void

  // 打印与导出
  listPrinters(): Promise<{ name: string; description: string; status: number; isDefault: boolean }[]>
  printSilent(options: { deviceName?: string; copies?: number }): Promise<boolean>
  print(options: { copies?: number }): Promise<boolean>
  onPrintDone(cb: (result: { success: boolean; reason?: string }) => void): () => void
  exportPDF(suggestedName: string): Promise<ExportResult>

  // 设置
  loadSettings(): Promise<unknown>
  saveSettings(settings: unknown): Promise<boolean>

  // 其他
  showItem(path: string): Promise<boolean>
  appInfo(): Promise<{ version: string; platform: string }>
}

declare global {
  interface Window {
    api: AppApi
  }
}

export {}
