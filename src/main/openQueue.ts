import type { BrowserWindow } from 'electron'
import { statSync } from 'node:fs'
import path from 'node:path'
import { OPEN_EXTS_SET } from '../shared/formats'
import { IPC } from '../shared/ipc'
import { authorizeFilePaths, isNetworkPath } from './security'

let pendingFiles: string[] = []
let rendererReady = false
let getTargetWindow: () => BrowserWindow | null = () => null

function isValidLocalDocFile(resolved: string): boolean {
  if (isNetworkPath(resolved)) return false
  if (!OPEN_EXTS_SET.has(path.extname(resolved).toLowerCase())) return false
  try {
    return statSync(resolved).isFile()
  } catch {
    return false
  }
}

/** 绑定主窗口获取器，供二次实例 / open-file 推送使用 */
export function bindOpenQueueWindow(getter: () => BrowserWindow | null): void {
  getTargetWindow = getter
}

/** 窗口关闭、重载或渲染进程崩溃时重置就绪态，确保新打开的文件暂存待新页面拉取 */
export function resetOpenQueueReady(): void {
  rendererReady = false
}

/** 从命令行参数中提取被打开的文档路径（跳过可执行文件与开发入口，支持 -- 后的短横线文件名与工作目录解析） */
export function filesFromArgv(
  argv: string[],
  workingDirectory?: string,
  isPackaged = true
): string[] {
  const startIdx = isPackaged ? 1 : 2
  const cwd = workingDirectory && !isNetworkPath(workingDirectory) ? workingDirectory : process.cwd()
  const out: string[] = []
  const seen = new Set<string>()
  let afterDoubleDash = false

  for (let i = startIdx; i < argv.length; i++) {
    const a = argv[i]
    if (typeof a !== 'string' || !a.trim()) continue
    if (!afterDoubleDash && a === '--') {
      afterDoubleDash = true
      continue
    }
    if (!afterDoubleDash && a.startsWith('-')) continue
    if (isNetworkPath(a)) continue
    const resolved = path.resolve(cwd, a)
    if (!isValidLocalDocFile(resolved)) continue
    const key = process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved
    if (seen.has(key)) continue
    seen.add(key)
    out.push(resolved)
  }
  return out
}

/** 将待打开路径入队；若渲染层已就绪则直接推送且不再滞留队列，避免重载/重建窗口重复导入 */
export function enqueueOpenFiles(files: string[]): void {
  const seen = new Set<string>()
  const valid: string[] = []
  for (const f of files) {
    if (typeof f !== 'string' || !f.trim() || isNetworkPath(f)) continue
    const resolved = path.resolve(f)
    if (!isValidLocalDocFile(resolved)) continue
    const key = process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved
    if (seen.has(key)) continue
    seen.add(key)
    valid.push(resolved)
  }
  if (valid.length === 0) return

  authorizeFilePaths(valid)
  const win = getTargetWindow()
  if (rendererReady && win && !win.isDestroyed()) {
    win.webContents.send(IPC.APP_OPEN_FILES, valid)
    return
  }
  const existingKeys = new Set(
    pendingFiles.map((p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p))
  )
  for (const p of valid) {
    const key = process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p
    if (!existingKeys.has(key)) {
      existingKeys.add(key)
      pendingFiles.push(p)
    }
  }
}

/** 渲染进程挂载并完成设置加载后一次性拉取并清空启动期暂存的文档路径 */
export function takePendingOpenFiles(): string[] {
  rendererReady = true
  return pendingFiles.splice(0)
}
