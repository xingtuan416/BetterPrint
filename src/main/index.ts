import { app, BrowserWindow, Menu } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { registerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null

/** 窗口图标：打包后取资源目录，开发期取项目 build/ */
function iconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico')
}

const OPEN_EXTS = new Set(['.pdf', '.docx', '.doc', '.xls', '.xlsx', '.ppt', '.pptx', '.png', '.jpg', '.jpeg', '.webp'])

/** 从命令行参数中提取被打开的文档路径（双击文件 / 右键打开方式） */
function filesFromArgv(argv: string[]): string[] {
  return argv
    .filter((a) => !a.startsWith('-') && OPEN_EXTS.has(path.extname(a).toLowerCase()) && existsSync(a))
}

/** 把文件路径列表推给渲染进程导入 */
function sendOpenFiles(win: BrowserWindow | null, files: string[]): void {
  if (!win || files.length === 0) return
  win.webContents.send('app:openFiles', files)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    frame: false,
    title: 'BetterPrint',
    backgroundColor: '#f5f5f7',
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      webSecurity: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    // 启动参数里带了文档（双击文件 / 命令行）→ 自动导入
    const files = filesFromArgv(process.argv)
    if (files.length > 0) sendOpenFiles(mainWindow, files)
  })
  mainWindow.on('maximize', () => mainWindow?.webContents.send('win:state', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('win:state', false))
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

// 单实例锁：二次启动时唤起已有窗口，并转发被打开的文档
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
    sendOpenFiles(win, filesFromArgv(argv))
  })

  // macOS：Finder 双击文件
  app.on('open-file', (_e, filePath) => {
    if (mainWindow) sendOpenFiles(mainWindow, [filePath])
  })

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    registerIpc(() => mainWindow)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
