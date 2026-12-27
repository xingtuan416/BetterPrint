import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type PrintRenderMessage, type PrintWindowApi } from '../shared/ipc'

/** 独立隐藏打印窗口专用极简桥接：仅暴露打印渲染握手，遵循最小权限原则 */
const printApi: PrintWindowApi = {
  onPrintRender: (cb) => {
    const listener = (_e: unknown, msg: PrintRenderMessage): void => cb(msg)
    ipcRenderer.on(IPC.PRINT_WINDOW_RENDER, listener)
    return () => ipcRenderer.removeListener(IPC.PRINT_WINDOW_RENDER, listener)
  },
  notifyPrintReady: (jobId, errMsg) => ipcRenderer.send(IPC.PRINT_WINDOW_READY, jobId, errMsg)
}

contextBridge.exposeInMainWorld('printApi', printApi)
