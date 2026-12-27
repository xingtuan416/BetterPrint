import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { IPC, type AppMenuAction } from '../shared/ipc'
import { registerIpc } from './ipc'
import { bindOpenQueueWindow, enqueueOpenFiles, filesFromArgv, resetOpenQueueReady } from './openQueue'
import { cleanupAllPrintStages, installAppProtocols, PROD_APP_ORIGIN, registerAppSchemes } from './protocol'
import { applyWindowSecurity, getDevRendererUrl, installCsp, installSessionSecurity } from './security'
import { cleanupAllScanJobs } from './services/scanner'
import { flushPendingSettingsSave } from './services/settings'

let mainWindow: BrowserWindow | null = null
let appInitialized = false
let quitting = false

registerAppSchemes()

/** 按平台解析窗口图标（Windows 用 .ico，Linux 用 .png，macOS 使用应用包图标） */
function iconPath(): string | undefined {
  if (process.platform === 'darwin') return undefined
  const file = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const target = app.isPackaged
    ? path.join(process.resourcesPath, file)
    : path.join(app.getAppPath(), 'build', file)
  return existsSync(target) ? target : undefined
}

function sendMenuAction(action: AppMenuAction): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.APP_MENU_ACTION, action)
  }
}

/** macOS 保留最小系统菜单并将 Cmd+Z / Cmd+Shift+Z / Cmd+A 路由至渲染层按焦点分发；Win/Linux 隐藏默认菜单栏 */
function configureAppMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', accelerator: 'CmdOrCtrl+Z', click: () => sendMenuAction('undo') },
        { label: '重做', accelerator: 'Shift+CmdOrCtrl+Z', click: () => sendMenuAction('redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { label: '全选', accelerator: 'CmdOrCtrl+A', click: () => sendMenuAction('selectAll') }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    return
  }

  const isMac = process.platform === 'darwin'
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const } : { frame: false }),
    title: 'BetterPrint',
    backgroundColor: '#f5f5f7',
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true
    }
  })
  mainWindow = win

  applyWindowSecurity(win)

  win.webContents.on('did-start-loading', () => resetOpenQueueReady())
  win.webContents.on('render-process-gone', () => resetOpenQueueReady())
  win.on('ready-to-show', () => {
    if (!win.isDestroyed()) win.show()
  })
  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC.WIN_STATE, true)
  })
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC.WIN_STATE, false)
  })
  win.on('enter-full-screen', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC.WIN_FULLSCREEN, true)
  })
  win.on('leave-full-screen', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC.WIN_FULLSCREEN, false)
  })
  win.on('closed', () => {
    resetOpenQueueReady()
    if (mainWindow === win) mainWindow = null
  })

  const devUrl = getDevRendererUrl()
  if (devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadURL(`${PROD_APP_ORIGIN}/index.html`)
  }
}

bindOpenQueueWindow(() => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null))

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  enqueueOpenFiles(filesFromArgv(process.argv, process.cwd(), app.isPackaged))

  app.on('second-instance', (_e, argv, workingDirectory) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    } else if (appInitialized) {
      createWindow()
    }
    enqueueOpenFiles(filesFromArgv(argv, workingDirectory, app.isPackaged))
  })

  app.on('open-file', (e, filePath) => {
    e.preventDefault()
    enqueueOpenFiles([filePath])
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    } else if (appInitialized) {
      createWindow()
    }
  })

  app.whenReady().then(() => {
    configureAppMenu()
    installAppProtocols()
    installSessionSecurity()
    installCsp()
    registerIpc(() => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null))
    appInitialized = true
    createWindow()

    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) createWindow()
    })
  })
}

app.on('before-quit', (e) => {
  if (quitting) return
  quitting = true
  e.preventDefault()
  void Promise.allSettled([flushPendingSettingsSave(), cleanupAllPrintStages(), cleanupAllScanJobs()]).finally(() => {
    app.exit(0)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
