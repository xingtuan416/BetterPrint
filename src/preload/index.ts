import { contextBridge, ipcRenderer, webUtils } from 'electron'

const api = {
  // 窗口控制
  minimize: (): void => ipcRenderer.send('win:minimize'),
  toggleMaximize: (): void => ipcRenderer.send('win:maximize'),
  close: (): void => ipcRenderer.send('win:close'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('win:isMaximized'),
  onWindowState: (cb: (maximized: boolean) => void): (() => void) => {
    const listener = (_e: unknown, maximized: boolean): void => cb(maximized)
    ipcRenderer.on('win:state', listener)
    return () => ipcRenderer.removeListener('win:state', listener)
  },

  // 文档
  openFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:openFiles'),
  pathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
  readFile: (path: string): Promise<{ name: string; path: string; size: number; data: Uint8Array }> =>
    ipcRenderer.invoke('file:read', path),
  detectConverters: (): Promise<{
    word: boolean
    excel: boolean
    powerPoint: boolean
    wpsWriter: boolean
    wpsSpreadsheet: boolean
    wpsPresentation: boolean
    libreOffice: boolean
  }> => ipcRenderer.invoke('convert:detect'),
  convertToPdfBuffer: (name: string, data: Uint8Array): Promise<{ data: Uint8Array }> =>
    ipcRenderer.invoke('convert:toPdfBuffer', name, data),
  onOpenFiles: (cb: (paths: string[]) => void): (() => void) => {
    const listener = (_e: unknown, paths: string[]): void => cb(paths)
    ipcRenderer.on('app:openFiles', listener)
    return () => ipcRenderer.removeListener('app:openFiles', listener)
  },

  // 打印与导出
  listPrinters: (): Promise<{ name: string; description: string; status: number; isDefault: boolean }[]> =>
    ipcRenderer.invoke('printers:list'),
  printSilent: (options: { deviceName?: string; copies?: number }): Promise<boolean> =>
    ipcRenderer.invoke('print:silent', options),
  print: (options: { copies?: number }): Promise<boolean> => ipcRenderer.invoke('print:print', options),
  onPrintDone: (cb: (result: { success: boolean; reason?: string }) => void): (() => void) => {
    const listener = (_e: unknown, result: { success: boolean; reason?: string }): void => cb(result)
    ipcRenderer.on('print:done', listener)
    return () => ipcRenderer.removeListener('print:done', listener)
  },
  exportPDF: (suggestedName: string): Promise<{ canceled: boolean; path?: string }> =>
    ipcRenderer.invoke('print:exportPDF', suggestedName),

  // 设置
  loadSettings: (): Promise<unknown> => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings: unknown): Promise<boolean> => ipcRenderer.invoke('settings:save', settings),

  // 其他
  showItem: (path: string): Promise<boolean> => ipcRenderer.invoke('shell:showItem', path),
  appInfo: (): Promise<{ version: string; platform: string }> => ipcRenderer.invoke('app:info')
}

contextBridge.exposeInMainWorld('api', api)
