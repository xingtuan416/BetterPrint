import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import type {
  ScanAcquireOptions,
  ScanAcquireResult,
  ScanColorMode,
  ScanDevicesResult,
  ScannerDevice,
  ScanPageData,
  ScanPageMeta
} from '../../shared/ipc'

const LIST_TIMEOUT_MS = 20_000
const SCAN_TIMEOUT_MS = 180_000
const MAX_SCAN_JOBS = 12
const SCAN_JOB_TTL_MS = 30 * 60 * 1000 // 30 minutes

interface StagedScanJob {
  workDir: string
  files: { path: string; name: string; mime: string; size: number; dpi?: number }[]
  createdAt: number
}

const knownDeviceIds = new Set<string>()
const activeScanJobs = new Map<string, StagedScanJob>()
let activeScanChild: ChildProcess | null = null
let activeScanCanceled = false

function scannerScript(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'scripts', 'scan.ps1')
    : path.join(app.getAppPath(), 'resources', 'scripts', 'scan.ps1')
}

function findScanImage(): string | null {
  const candidates = ['/usr/bin/scanimage', '/usr/local/bin/scanimage', '/opt/homebrew/bin/scanimage']
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  for (const dir of (process.env['PATH'] ?? '').split(path.delimiter)) {
    const trimmed = dir.trim()
    if (!trimmed) continue
    const full = path.join(trimmed, 'scanimage')
    if (existsSync(full)) return full
  }
  return null
}

/** 校验设备 ID 是否来自最近一次 listScanners() 枚举结果，防止渲染端注入任意 SANE URI 或 CLI 标志 */
export function isKnownScannerDeviceId(deviceId: string): boolean {
  if (!deviceId || deviceId.length > 512) return false
  return knownDeviceIds.has(deviceId)
}

/** 从 PNG 二进制的 pHYs 块读取真实物理 DPI（用于原生扫描框或驱动对齐 DPI 时校正物理尺寸） */
export function parsePngDpi(buf: Uint8Array): number | undefined {
  // PNG 签名 8 字节，后续为 [4B length][4B type][data][4B crc]
  if (buf.byteLength < 33) return undefined
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return undefined
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let offset = 8
  while (offset + 12 <= buf.byteLength) {
    const len = view.getUint32(offset, false)
    const type =
      String.fromCharCode(buf[offset + 4], buf[offset + 5], buf[offset + 6], buf[offset + 7])
    const dataStart = offset + 8
    const nextOffset = dataStart + len + 4
    if (nextOffset > buf.byteLength) break
    if (type === 'pHYs' && len === 9) {
      const ppuX = view.getUint32(dataStart, false)
      const ppuY = view.getUint32(dataStart + 4, false)
      const unit = buf[dataStart + 8]
      // unit === 1 表示每米像素数（1 inch = 0.0254 m）
      if (unit === 1 && ppuX > 0 && ppuY > 0) {
        const dpi = Math.round(((ppuX + ppuY) / 2) * 0.0254)
        if (dpi >= 50 && dpi <= 2400) return dpi
      }
      return undefined
    }
    if (type === 'IDAT' || type === 'IEND') break
    offset = nextOffset
  }
  return undefined
}

function execFilePromise(
  cmd: string,
  args: string[],
  timeout: number
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const detail = [stderr?.trim(), stdout?.trim(), err.message].filter(Boolean).join('\n')
        reject(new Error(detail || '扫描进程执行失败'))
      } else {
        resolve({ stdout: stdout ?? '', stderr: stderr ?? '' })
      }
    })
  })
}

function killScanChild(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid) {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } catch {
      // ignore
    }
  } else if (child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      try {
        child.kill('SIGTERM')
      } catch {
        // ignore
      }
    }
  }
  try {
    child.kill()
  } catch {
    // ignore
  }
}

/** 支持用户主动取消与进程组回收的扫描子进程执行器 */
function runCancellableScan(cmd: string, args: string[], timeout: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    activeScanCanceled = false
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32'
    })
    activeScanChild = child

    let stdout = ''
    let stderr = ''
    let settled = false

    const finish = (err?: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (activeScanChild === child) activeScanChild = null
      if (err) reject(err)
      else resolve({ stdout, stderr })
    }

    child.stdout?.on('data', (d: Buffer) => {
      if (stdout.length < 4 * 1024 * 1024) stdout += d.toString('utf-8')
    })
    child.stderr?.on('data', (d: Buffer) => {
      if (stderr.length < 4 * 1024 * 1024) stderr += d.toString('utf-8')
    })

    const timer = setTimeout(() => {
      killScanChild(child)
      finish(new Error('ETIMEDOUT'))
    }, timeout)

    child.on('close', (code) => {
      if (activeScanCanceled) {
        finish(new Error('SCAN_CANCELED'))
        return
      }
      if (code === 0) {
        finish()
        return
      }
      const detail = [stderr.trim(), stdout.trim(), `进程退出码 ${code}`].filter(Boolean).join('\n')
      finish(new Error(detail || '扫描进程执行失败'))
    })
    child.on('error', (err) => finish(err))
  })
}

export function cancelActiveScan(): boolean {
  if (!activeScanChild) return false
  activeScanCanceled = true
  killScanChild(activeScanChild)
  return true
}

/** 解析 SANE `scanimage -f '%d||%v %m||%v%n'` 输出为设备列表 */
export function parseSaneDeviceList(output: string): ScannerDevice[] {
  const devices: ScannerDevice[] = []
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || !line.includes('||')) continue
    const [id, rawName, manufacturer] = line.split('||').map((s) => s.trim())
    if (!id) continue
    devices.push({
      id,
      name: rawName || id,
      manufacturer: manufacturer || undefined,
      hasFeeder: true
    })
  }
  return devices
}

/** 解析 Windows WIA PowerShell JSON 输出为设备列表 */
export function parseWiaDeviceList(stdout: string): ScannerDevice[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed = JSON.parse(trimmed) as unknown
  const arr = Array.isArray(parsed) ? parsed : [parsed]
  return arr
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      id: String(item.id ?? '').trim(),
      name: String(item.name ?? item.id ?? '').trim(),
      manufacturer: item.manufacturer ? String(item.manufacturer).trim() : undefined,
      hasFeeder: Boolean(item.hasFeeder)
    }))
    .filter((d) => d.id.length > 0)
}

/** 按 Windows SDK wiadef.h 精确映射 WIA / SANE 错误码为中文提示 */
export function mapScannerError(rawMessage: string): string {
  const msg = rawMessage || ''
  if (/WIA_ERROR_NO_FEEDER/i.test(msg)) {
    return '该扫描仪不支持自动输稿器（ADF），请切换为「平板单页」扫描'
  }
  if (/0x80210002|PAPER_JAM|jammed/i.test(msg)) {
    return '扫描仪进纸卡纸，请先清理卡纸再重试'
  }
  if (/0x80210003|PAPER_EMPTY|out of paper|feeder.*empty|no documents/i.test(msg)) {
    return '输稿器里没有纸张，请放入纸张后重试'
  }
  if (/0x80210005|OFFLINE/i.test(msg)) {
    return '扫描仪当前离线，请检查电源以及 USB 或网络连接'
  }
  if (/0x80210006|BUSY|device busy/i.test(msg)) {
    return '扫描仪正忙，请稍候或关闭其他扫描软件后再试'
  }
  if (/0x80210007|WARMING_UP/i.test(msg)) {
    return '扫描仪正在预热，请稍候片刻再重试'
  }
  if (/0x80210008|USER_INTERVENTION/i.test(msg)) {
    return '扫描仪需要人工干预（请检查面板提示、纸盒或盖板）后重试'
  }
  if (/0x80210010|COVER_OPEN/i.test(msg)) {
    return '扫描仪盖板未合紧，请合上盖板后重试'
  }
  if (/0x80210015|WIA_ERROR_NO_DEVICE|no scanners were identified/i.test(msg)) {
    return '未找到可用扫描仪，请检查驱动是否已安装并已开启电源'
  }
  if (/0x80210001|GENERAL_ERROR/i.test(msg)) {
    return '扫描仪返回常规错误或连接异常，请稍后重试；也可尝试勾选「使用系统扫描弹窗」'
  }
  if (/ETIMEDOUT|TIMEOUT/i.test(msg)) {
    return '扫描响应超时，请检查扫描仪状态后重试'
  }
  const clean = msg.replace(/\r?\n/g, ' ').trim()
  return clean.length > 160 ? `${clean.slice(0, 160)}…` : clean || '扫描失败，请检查设备连接后重试'
}

function saneModeArg(mode: ScanColorMode): string {
  if (mode === 'gray') return 'Gray'
  if (mode === 'bw') return 'Lineart'
  return 'Color'
}

/** 探测 SANE 设备真实支持的 --source 与 --mode 选项（行首锚定，仅剥离行尾默认 [value]，保留 Brother 等值内方括号） */
export function parseSaneOptionChoices(helpOutput: string, flag: string): string[] {
  const lineRe = new RegExp(`^\\s*--${flag}(?:=|\\s+)(.+)$`, 'im')
  const m = helpOutput.match(lineRe)
  if (!m) return []
  const cleaned = m[1].replace(/\s+\[[^\]]*\]\s*$/, '').trim()
  if (!cleaned) return []
  return cleaned
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
}

async function resolveSaneArgs(
  scanimage: string,
  deviceId: string,
  colorMode: ScanColorMode,
  source: 'flatbed' | 'feeder'
): Promise<{ mode: string; sourceArg: string | null }> {
  let mode = saneModeArg(colorMode)
  let sourceArg: string | null = source === 'feeder' ? 'ADF' : null
  try {
    const args = deviceId ? ['-d', deviceId, '-A'] : ['-A']
    const { stdout } = await execFilePromise(scanimage, args, 8000)
    const modeChoices = parseSaneOptionChoices(stdout, 'mode')
    if (modeChoices.length > 0) {
      const modePattern =
        colorMode === 'gray'
          ? /gr[ae]y/i
          : colorMode === 'bw'
            ? /lineart|mono|black|binary|halftone|b\s*&\s*w/i
            : /color|rgb/i
      const matched = modeChoices.find((c) => modePattern.test(c))
      if (matched) mode = matched
    }
    const srcChoices = parseSaneOptionChoices(stdout, 'source')
    if (srcChoices.length > 0) {
      if (source === 'feeder') {
        const matched = srcChoices.find((c) => /adf|feeder/i.test(c))
        if (matched) sourceArg = matched
      } else {
        const matched = srcChoices.find((c) => /flatbed|platen|normal/i.test(c))
        if (matched) sourceArg = matched
      }
    }
  } catch {
    // 探测失败时回退默认参数
  }
  return { mode, sourceArg }
}

function isInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir)
  const resolvedTarget = path.resolve(targetPath)
  const normBase = process.platform === 'win32' ? resolvedBase.toLowerCase() : resolvedBase
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget
  return normTarget.startsWith(normBase + path.sep)
}

async function pruneOldScanJobs(): Promise<void> {
  const now = Date.now()
  for (const [id, job] of activeScanJobs.entries()) {
    if (now - job.createdAt > SCAN_JOB_TTL_MS || activeScanJobs.size > MAX_SCAN_JOBS) {
      activeScanJobs.delete(id)
      await rm(job.workDir, { recursive: true, force: true }).catch(() => {})
    }
  }
}

/** 按页读取暂存扫描结果（单页直出，规避多页无损 PNG 触顶 128 MB Mojo IPC 上限） */
export async function readScanJobPage(jobId: string, index: number): Promise<ScanPageData | null> {
  if (typeof jobId !== 'string' || !Number.isInteger(index) || index < 0) return null
  const job = activeScanJobs.get(jobId)
  if (!job || index >= job.files.length) return null
  const entry = job.files[index]
  const buf = await readFile(entry.path)
  return {
    name: entry.name,
    mime: entry.mime,
    data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    dpi: entry.dpi
  }
}

export async function releaseScanJob(jobId: string): Promise<void> {
  if (typeof jobId !== 'string') return
  const job = activeScanJobs.get(jobId)
  if (!job) return
  activeScanJobs.delete(jobId)
  await rm(job.workDir, { recursive: true, force: true }).catch(() => {})
}

export async function cleanupAllScanJobs(): Promise<void> {
  cancelActiveScan()
  const ids = Array.from(activeScanJobs.keys())
  await Promise.all(ids.map((id) => releaseScanJob(id)))
}

/** 枚举本机可用的硬件扫描仪（Windows 原生 WIA / Linux & macOS SANE） */
export async function listScanners(): Promise<ScanDevicesResult> {
  if (process.platform === 'win32') {
    const script = scannerScript()
    if (!existsSync(script)) {
      return { ok: false, backend: 'wia', devices: [], message: '缺少扫描组件脚本 scan.ps1' }
    }
    const resultFile = path.join(os.tmpdir(), 'betterprint-scan', `list-${randomUUID()}.json`)
    await mkdir(path.dirname(resultFile), { recursive: true })
    try {
      const { stdout } = await execFilePromise(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          script,
          '-Action',
          'list',
          '-ResultFile',
          resultFile
        ],
        LIST_TIMEOUT_MS
      )
      const rawJson = existsSync(resultFile) ? await readFile(resultFile, 'utf-8') : stdout
      const devices = parseWiaDeviceList(rawJson)
      knownDeviceIds.clear()
      for (const d of devices) knownDeviceIds.add(d.id)
      return {
        ok: true,
        backend: 'wia',
        devices,
        message: devices.length === 0 ? '未检测到已连接的扫描仪（支持 USB 与局域网 WIA 一体机）' : undefined
      }
    } catch (err) {
      return {
        ok: false,
        backend: 'wia',
        devices: [],
        message: mapScannerError((err as Error).message)
      }
    } finally {
      await rm(resultFile, { force: true }).catch(() => {})
    }
  }

  const scanimage = findScanImage()
  if (!scanimage) {
    return {
      ok: true,
      backend: 'unsupported',
      devices: [],
      message:
        process.platform === 'darwin'
          ? 'macOS 未检测到 SANE 扫描命令（scanimage）。你可以先用系统「图像捕捉」扫描后拖入窗口，或运行 brew install sane-backends 启用直扫。'
          : '当前系统未安装 SANE 扫描工具（scanimage），请先安装 sane-utils 软件包后再刷新设备。'
    }
  }

  try {
    const { stdout } = await execFilePromise(scanimage, ['-f', '%d||%v %m||%v%n'], LIST_TIMEOUT_MS)
    const devices = parseSaneDeviceList(stdout)
    knownDeviceIds.clear()
    for (const d of devices) knownDeviceIds.add(d.id)
    return {
      ok: true,
      backend: 'sane',
      devices,
      message: devices.length === 0 ? '未检测到 SANE 扫描仪，请检查设备连接与驱动权限' : undefined
    }
  } catch (err) {
    return {
      ok: false,
      backend: 'sane',
      devices: [],
      message: mapScannerError((err as Error).message)
    }
  }
}

/** 从指定扫描仪执行一次扫描（平板单页或输稿器连续多页），将结果暂存于任务目录并按页读取 */
export async function scanAcquire(options: ScanAcquireOptions): Promise<ScanAcquireResult> {
  await pruneOldScanJobs()
  const jobId = `scan-${randomUUID()}`
  const workDir = path.join(os.tmpdir(), 'betterprint-scan', jobId)
  await mkdir(workDir, { recursive: true })
  let keepWorkDir = false

  try {
    let fileList: string[] = []

    if (process.platform === 'win32') {
      const script = scannerScript()
      if (!existsSync(script)) {
        return { ok: false, pages: [], message: '缺少扫描组件脚本 scan.ps1' }
      }
      const resultFile = path.join(workDir, 'result.json')
      const args = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        script,
        '-Action',
        'scan',
        '-Dpi',
        String(options.dpi),
        '-ColorMode',
        options.colorMode,
        '-Source',
        options.source,
        '-OutputDir',
        workDir,
        '-ResultFile',
        resultFile
      ]
      if (options.deviceId) args.push('-DeviceId', options.deviceId)
      if (options.useSystemDialog) args.push('-UseSystemDialog')

      const { stdout } = await runCancellableScan('powershell.exe', args, SCAN_TIMEOUT_MS)
      const rawJson = existsSync(resultFile) ? await readFile(resultFile, 'utf-8') : stdout
      const trimmed = rawJson.trim()
      const result = trimmed ? (JSON.parse(trimmed) as { canceled?: boolean; files?: string[] }) : { files: [] }
      if (result.canceled) {
        return { ok: true, canceled: true, pages: [] }
      }

      // 严格校验返回路径位于本次任务 workDir 内
      fileList = (result.files ?? []).filter((f) => typeof f === 'string' && isInsideDir(f, workDir) && existsSync(f))
    } else {
      const scanimage = findScanImage()
      if (!scanimage) {
        return { ok: false, pages: [], message: '当前系统未检测到 scanimage 扫描组件' }
      }

      const { mode, sourceArg } = await resolveSaneArgs(scanimage, options.deviceId, options.colorMode, options.source)
      // SANE 按从左到右解析参数：必须先设 --source 再设 --mode 与 --resolution，防止触发 SANE_INFO_RELOAD_OPTIONS 覆盖参数
      const baseArgs: string[] = []
      if (options.deviceId) baseArgs.push('-d', options.deviceId)
      if (sourceArg) baseArgs.push(`--source=${sourceArg}`)
      baseArgs.push('--format=png', `--mode=${mode}`, `--resolution=${options.dpi}`)

      if (options.source === 'feeder') {
        const pattern = path.join(workDir, 'page-%03d.png')
        try {
          await runCancellableScan(scanimage, [...baseArgs, `--batch=${pattern}`], SCAN_TIMEOUT_MS)
        } catch (batchErr) {
          const rawErr = (batchErr as Error).message || ''
          if (rawErr === 'SCAN_CANCELED') {
            return { ok: true, canceled: true, pages: [] }
          }
          const existing = (await readdir(workDir)).filter((f) => f.endsWith('.png'))
          const isHardFailure = /jam|cover|busy|offline|invalid|cancelled|canceled/i.test(rawErr)
          if (existing.length === 0 || isHardFailure) {
            throw batchErr
          }
        }
      } else {
        const outPath = path.join(workDir, 'page-001.png')
        await runCancellableScan(scanimage, [...baseArgs, '-o', outPath], SCAN_TIMEOUT_MS)
      }

      const entries = (await readdir(workDir)).filter((f) => f.endsWith('.png')).toSorted()
      fileList = entries.map((entry) => path.join(workDir, entry))
    }

    if (fileList.length === 0) {
      return { ok: false, pages: [], message: '扫描仪未返回图像，请确认已放好纸张后重试' }
    }

    // 扫描各页头部元数据并暂存，由渲染层按页调用 scanReadPage 拉取（单页 < 30 MB，永不触发 128 MB IPC 上限）
    const stagedFiles: StagedScanJob['files'] = []
    const pageMeta: ScanPageMeta[] = []
    for (let i = 0; i < fileList.length; i++) {
      const fpath = fileList[i]
      const buf = await readFile(fpath)
      const dpi = parsePngDpi(buf)
      const name = `scan-${String(i + 1).padStart(3, '0')}.png`
      stagedFiles.push({ path: fpath, name, mime: 'image/png', size: buf.byteLength, dpi })
      pageMeta.push({ name, mime: 'image/png', size: buf.byteLength, dpi })
    }

    activeScanJobs.set(jobId, { workDir, files: stagedFiles, createdAt: Date.now() })
    keepWorkDir = true
    return { ok: true, jobId, pageMeta, pages: [] }
  } catch (err) {
    const rawMsg = (err as Error).message || ''
    if (rawMsg === 'SCAN_CANCELED') {
      return { ok: true, canceled: true, pages: [] }
    }
    return {
      ok: false,
      pages: [],
      message: mapScannerError(rawMsg)
    }
  } finally {
    if (!keepWorkDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => {})
    }
  }
}
