import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { convertToPdfBuffer, detectConverters } from './convert'

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'betterprint-settings.json')
}

export function registerIpc(getWin: () => BrowserWindow | null): void {
  // ── 窗口控制 ──────────────────────────────────────────────
  ipcMain.on('win:minimize', () => getWin()?.minimize())
  ipcMain.on('win:maximize', () => {
    const win = getWin()
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('win:close', () => getWin()?.close())
  ipcMain.handle('win:isMaximized', () => !!getWin()?.isMaximized())

  // ── 文件导入 ──────────────────────────────────────────────
  ipcMain.handle('dialog:openFiles', async () => {
    const win = getWin()
    if (!win) return []
    const res = await dialog.showOpenDialog(win, {
      title: '导入文档',
      buttonLabel: '导入',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '支持的文档（PDF / Word / 表格 / 演示 / 图片）',
          extensions: ['pdf', 'docx', 'doc', 'xls', 'xlsx', 'ppt', 'pptx', 'png', 'jpg', 'jpeg', 'webp']
        },
        { name: 'PDF 文档', extensions: ['pdf'] },
        { name: 'Word 文档', extensions: ['docx', 'doc'] },
        { name: '表格', extensions: ['xls', 'xlsx'] },
        { name: '演示文稿', extensions: ['ppt', 'pptx'] },
        { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }
      ]
    })
    return res.canceled ? [] : res.filePaths
  })

  ipcMain.handle('file:read', (_e, filePath: string) => {
    const stat = fs.statSync(filePath)
    const buf = fs.readFileSync(filePath)
    return {
      name: path.basename(filePath),
      path: filePath,
      size: stat.size,
      data: new Uint8Array(buf)
    }
  })

  // ── 文档转换（doc/xls/ppt 全家桶，走本机 Office/WPS/LibreOffice）──
  ipcMain.handle('convert:detect', () => detectConverters())
  ipcMain.handle('convert:toPdfBuffer', (_e, name: string, data: Uint8Array) => {
    return convertToPdfBuffer(name, data)
  })

  // ── 打印与导出 ────────────────────────────────────────────
  /** 打印机列表（双面向导内置选择用） */
  ipcMain.handle('printers:list', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? getWin()
    if (!win) return []
    const list = await win.webContents.getPrintersAsync()
    return list.map((p) => ({
      name: p.name,
      description: p.description ?? '',
      status: p.status ?? 0,
      isDefault: !!p.isDefault
    }))
  })

  /** 静默打印（跳过系统对话框，直接发往指定打印机） */
  ipcMain.handle('print:silent', (e, options: { deviceName?: string; copies?: number }) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? getWin()
    if (!win) return false
    win.webContents.print(
      {
        silent: true,
        printBackground: true,
        deviceName: options?.deviceName || undefined,
        copies: Math.max(1, Math.min(999, options?.copies ?? 1)),
        margins: { marginType: 'none' }
      },
      (success, reason) => {
        win.webContents.send('print:done', { success, reason })
      }
    )
    return true
  })

  ipcMain.handle('print:print', (e, options: { copies?: number }) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? getWin()
    if (!win) return false
    win.webContents.print(
      {
        silent: false,
        printBackground: true,
        copies: Math.max(1, Math.min(999, options?.copies ?? 1)),
        margins: { marginType: 'none' }
      },
      (success, reason) => {
        win.webContents.send('print:done', { success, reason })
      }
    )
    return true
  })

  ipcMain.handle('print:exportPDF', async (e, suggestedName: string) => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? getWin()
    if (!win) return { canceled: true }
    const res = await dialog.showSaveDialog(win, {
      title: '导出 PDF',
      defaultPath: suggestedName || 'BetterPrint.pdf',
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
    })
    if (res.canceled || !res.filePath) return { canceled: true }
    const buf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true
    })
    fs.writeFileSync(res.filePath, buf)
    return { canceled: false, path: res.filePath }
  })

  // ── 设置持久化 ────────────────────────────────────────────
  ipcMain.handle('settings:load', () => {
    try {
      return JSON.parse(fs.readFileSync(settingsPath(), 'utf-8'))
    } catch {
      return null
    }
  })

  ipcMain.handle('settings:save', (_e, settings: unknown) => {
    try {
      fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
      fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf-8')
      return true
    } catch {
      return false
    }
  })

  // ── 其他 ──────────────────────────────────────────────────
  ipcMain.handle('shell:showItem', (_e, p: string) => {
    shell.showItemInFolder(p)
    return true
  })

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform
  }))
}
