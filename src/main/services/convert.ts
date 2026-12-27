import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app } from 'electron'
import { getFileExt } from '../../shared/formats'
import type { ConverterInfo } from '../../shared/ipc'

export type Engine =
  | 'word'
  | 'excel'
  | 'powerPoint'
  | 'wpsWriter'
  | 'wpsSpreadsheet'
  | 'wpsPresentation'
  | 'libreOffice'

const CONVERT_TIMEOUT_MS = 90_000

/** Windows 扩展名 → 可用引擎优先级（MS Office → WPS → LibreOffice） */
const EXT_ENGINES_WIN: Record<string, Engine[]> = {
  doc: ['word', 'wpsWriter', 'libreOffice'],
  docx: ['word', 'wpsWriter', 'libreOffice'],
  xls: ['excel', 'wpsSpreadsheet', 'libreOffice'],
  xlsx: ['excel', 'wpsSpreadsheet', 'libreOffice'],
  ppt: ['powerPoint', 'wpsPresentation', 'libreOffice'],
  pptx: ['powerPoint', 'wpsPresentation', 'libreOffice']
}

const ENGINE_LABEL: Record<Engine, string> = {
  word: 'Word',
  excel: 'Excel',
  powerPoint: 'PowerPoint',
  wpsWriter: 'WPS 文字',
  wpsSpreadsheet: 'WPS 表格',
  wpsPresentation: 'WPS 演示',
  libreOffice: 'LibreOffice'
}

export function isConvertible(name: string): boolean {
  return getFileExt(name) in EXT_ENGINES_WIN
}

/** 按平台与扩展名返回转换引擎优先级列表 */
export function getEngineChain(name: string, platform: NodeJS.Platform = process.platform): Engine[] {
  const winChain = EXT_ENGINES_WIN[getFileExt(name)]
  if (!winChain) return []
  return platform === 'win32' ? winChain : ['libreOffice']
}

function hasProgId(progid: string): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false)
  return new Promise((resolve) => {
    execFile('reg', ['query', `HKCR\\${progid}\\CLSID`, '/ve'], { timeout: 8000 }, (err, stdout) =>
      resolve(!err && stdout.trim().length > 0)
    )
  })
}

function findSoffice(): string | null {
  let candidates: string[]
  let binNames: string[]

  if (process.platform === 'win32') {
    candidates = [
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
      path.join(os.homedir(), 'AppData\\Local\\Programs\\LibreOffice\\program\\soffice.exe')
    ]
    binNames = ['soffice.exe']
  } else if (process.platform === 'darwin') {
    candidates = [
      '/Applications/LibreOffice.app/Contents/MacOS/soffice',
      '/opt/homebrew/bin/soffice',
      '/usr/local/bin/soffice'
    ]
    binNames = ['soffice']
  } else {
    candidates = ['/usr/bin/soffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice', '/usr/bin/libreoffice']
    binNames = ['soffice', 'libreoffice']
  }

  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  for (const dir of (process.env['PATH'] ?? '').split(path.delimiter)) {
    const trimmed = dir.trim()
    if (!trimmed) continue
    for (const bin of binNames) {
      const p = path.join(trimmed, bin)
      if (existsSync(p)) return p
    }
  }
  return null
}

function converterScript(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'scripts', 'convert.ps1')
    : path.join(app.getAppPath(), 'resources', 'scripts', 'convert.ps1')
}

async function detectConverters(): Promise<ConverterInfo> {
  const libreOffice = findSoffice() !== null
  if (process.platform !== 'win32') {
    return {
      word: false,
      excel: false,
      powerPoint: false,
      wpsWriter: false,
      wpsSpreadsheet: false,
      wpsPresentation: false,
      libreOffice
    }
  }
  const [word, excel, powerPoint, wpsWriter, wpsSpreadsheet, wpsPresentation] = await Promise.all([
    hasProgId('Word.Application'),
    hasProgId('Excel.Application'),
    hasProgId('PowerPoint.Application'),
    hasProgId('KWPS.Application'),
    hasProgId('KET.Application'),
    hasProgId('KWPP.Application')
  ])
  return { word, excel, powerPoint, wpsWriter, wpsSpreadsheet, wpsPresentation, libreOffice }
}

function killPidWin32(pid: number): Promise<void> {
  return new Promise((resolve) => {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    killer.once('close', () => resolve())
    killer.once('error', () => resolve())
  })
}

async function killProcessTree(child: ReturnType<typeof spawn>, extraPidFile?: string): Promise<void> {
  if (process.platform === 'win32') {
    const tasks: Promise<void>[] = []
    if (child.pid) tasks.push(killPidWin32(child.pid))
    // 清理 DCOM 派生的新 Office/WPS 孤儿进程（由 convert.ps1 写入 pidFile）
    if (extraPidFile && existsSync(extraPidFile)) {
      try {
        const pidText = (await readFile(extraPidFile, 'utf-8')).trim()
        const comPid = Number.parseInt(pidText, 10)
        if (Number.isInteger(comPid) && comPid > 0) {
          tasks.push(killPidWin32(comPid))
        }
      } catch {
        // ignore
      }
    }
    await Promise.all(tasks)
    try {
      child.kill()
    } catch {
      // ignore
    }
    return
  }

  // macOS / Linux：杀死 detached 进程组（含 soffice.bin 子进程）并在必要时 SIGKILL 兜底
  if (child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      try {
        child.kill('SIGTERM')
      } catch {
        // ignore
      }
    }
    await new Promise((r) => setTimeout(r, 800))
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      try {
        child.kill('SIGKILL')
      } catch {
        // ignore
      }
    }
  }
}

function runWithTimeout(
  child: ReturnType<typeof spawn>,
  opts?: { errorFile?: string; pidFile?: string }
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    let errOut = ''
    child.stderr?.on('data', (d: Buffer) => {
      errOut += d.toString('utf-8')
    })

    const finish = (err?: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else resolve()
    }

    const timer = setTimeout(() => {
      void killProcessTree(child, opts?.pidFile).finally(() => finish(new Error('TIMEOUT')))
    }, CONVERT_TIMEOUT_MS)

    // 监听 close（确保 stderr 管道完全排空）避免丢失错误详情
    child.on('close', (code) => {
      if (code === 0) {
        finish()
        return
      }
      void (async () => {
        let utf8Err = ''
        if (opts?.errorFile && existsSync(opts.errorFile)) {
          try {
            utf8Err = (await readFile(opts.errorFile, 'utf-8')).trim()
          } catch {
            // fallback to stderr
          }
        }
        const detail = (utf8Err || errOut.trim()).slice(-300)
        finish(new Error(detail || `进程退出码 ${code}`))
      })()
    })
    child.on('error', (err) => finish(err))
  })
}

async function runSingleEngine(engine: Engine, inputPath: string, outDir: string, pdfPath: string): Promise<void> {
  await rm(pdfPath, { force: true })
  if (engine === 'libreOffice') {
    const soffice = findSoffice()
    if (!soffice) throw new Error('未找到 LibreOffice 可执行文件')
    const profileDir = path.join(outDir, 'lo-profile')
    await mkdir(profileDir, { recursive: true })
    try {
      await runWithTimeout(
        spawn(
          soffice,
          [
            `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
            '--headless',
            '--norestore',
            '--convert-to',
            'pdf',
            '--outdir',
            outDir,
            inputPath
          ],
          {
            stdio: ['ignore', 'ignore', 'pipe'],
            windowsHide: true,
            detached: process.platform !== 'win32'
          }
        )
      )
    } finally {
      await rm(profileDir, { recursive: true, force: true }).catch(() => {})
    }
  } else {
    const errorFile = path.join(outDir, `err-${engine}.txt`)
    const pidFile = path.join(outDir, `pid-${engine}.txt`)
    try {
      await runWithTimeout(
        spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            converterScript(),
            '-App',
            engine,
            '-InputPath',
            inputPath,
            '-OutputPath',
            pdfPath,
            '-ErrorFile',
            errorFile,
            '-PidFile',
            pidFile
          ],
          { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }
        ),
        { errorFile, pidFile }
      )
    } finally {
      await rm(errorFile, { force: true }).catch(() => {})
      await rm(pidFile, { force: true }).catch(() => {})
    }
  }

  if (!existsSync(pdfPath)) throw new Error('转换未产生输出文件')
}

async function convertToPdf(inputPath: string, engineHint?: Engine, customOutDir?: string): Promise<string> {
  const baseName = path.basename(inputPath)
  const ext = getFileExt(baseName)
  const chain = engineHint ? [engineHint] : getEngineChain(baseName)
  if (chain.length === 0) throw new Error(`不支持的转换格式：.${ext || '(无扩展名)'}`)

  const info = await detectConverters()
  const available = chain.filter((e) => info[e])
  if (available.length === 0) {
    if (process.platform !== 'win32') {
      throw new Error(
        `本机未检测到 LibreOffice，无法直接转换 .${ext}。可安装免费的开源 LibreOffice，或先将文档另存为 PDF 后导入。`
      )
    }
    throw new Error(
      `本机没有可转换 .${ext} 的组件（${chain.map((e) => ENGINE_LABEL[e]).join(' / ')}）。` +
        `可安装免费的开源 LibreOffice，或用 Office/WPS 将文件另存为 PDF 后导入。`
    )
  }

  const outDir =
    customOutDir ??
    path.join(app.getPath('temp'), 'betterprint-convert', `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  await mkdir(outDir, { recursive: true })
  const pdfPath = path.join(outDir, `${baseName.replace(/\.[^.]+$/, '')}.pdf`)

  const errors: string[] = []
  for (const engine of available) {
    try {
      await runSingleEngine(engine, inputPath, outDir, pdfPath)
      return pdfPath
    } catch (err) {
      await rm(pdfPath, { force: true }).catch(() => {})
      const reason = err instanceof Error ? err.message : String(err)
      if (reason.includes('TIMEOUT')) {
        errors.push(`${ENGINE_LABEL[engine]} 超时（90 秒，请确认文档未加密且未被其他窗口锁定后重试）`)
      } else {
        errors.push(`${ENGINE_LABEL[engine]} 失败：${reason}`)
      }
    }
  }

  if (!customOutDir) {
    await rm(outDir, { recursive: true, force: true }).catch(() => {})
  }
  throw new Error(`文档转换失败（${errors.join('；')}）`)
}

/** 接收文档字节 → 独立任务目录使用固定短名落盘转换 → 返回 PDF 字节，并在 finally 中整目录清理 */
export async function convertToPdfBuffer(name: string, data: Uint8Array): Promise<Uint8Array> {
  const ext = getFileExt(name)
  if (!ext || !(ext in EXT_ENGINES_WIN)) {
    throw new Error(`不支持的转换格式：.${ext || '(无扩展名)'}`)
  }
  const jobDir = path.join(
    app.getPath('temp'),
    'betterprint-convert',
    `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  )
  await mkdir(jobDir, { recursive: true })
  // 使用固定短名 in.<ext> / in.pdf，规避 Excel 218 字符路径上限、方括号 [ ]、Windows 保留名及点文件问题
  const inputPath = path.join(jobDir, `in.${ext}`)
  await writeFile(inputPath, data)
  try {
    const pdfPath = await convertToPdf(inputPath, undefined, jobDir)
    const buf = await readFile(pdfPath)
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  } finally {
    await rm(jobDir, { recursive: true, force: true }).catch(() => {})
  }
}
