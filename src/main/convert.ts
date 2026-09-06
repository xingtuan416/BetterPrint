import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'

/** 可转换的文档格式（走本机 Office / WPS / LibreOffice 转 PDF） */
export const CONVERTIBLE_EXTS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'] as const

export interface ConverterInfo {
  /** MS Office 三件套 */
  word: boolean
  excel: boolean
  powerPoint: boolean
  /** WPS 三件套 */
  wpsWriter: boolean
  wpsSpreadsheet: boolean
  wpsPresentation: boolean
  libreOffice: boolean
}

type Engine = 'word' | 'excel' | 'powerPoint' | 'wpsWriter' | 'wpsSpreadsheet' | 'wpsPresentation' | 'libreOffice'

const CONVERT_TIMEOUT_MS = 90_000

/** 扩展名 → 可用引擎的优先级（Office 原生 → WPS → LibreOffice） */
const EXT_ENGINES: Record<string, Engine[]> = {
  doc: ['word', 'wpsWriter', 'libreOffice'],
  docx: ['word', 'wpsWriter', 'libreOffice'],
  xls: ['excel', 'wpsSpreadsheet', 'libreOffice'],
  xlsx: ['excel', 'wpsSpreadsheet', 'libreOffice'],
  ppt: ['powerPoint', 'wpsPresentation', 'libreOffice'],
  pptx: ['powerPoint', 'wpsPresentation', 'libreOffice']
}

export function isConvertible(name: string): boolean {
  const ext = (name.toLowerCase().split('.').pop() ?? '')
  return ext in EXT_ENGINES
}

function hasProgId(progid: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('reg', ['query', `HKCR\\${progid}\\CLSID`, '/ve'], { timeout: 8000 }, (err, stdout) =>
      resolve(!err && stdout.trim().length > 0)
    )
  })
}

function findSoffice(): string | null {
  const candidates = [
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    path.join(os.homedir(), 'AppData\\Local\\Programs\\LibreOffice\\program\\soffice.exe')
  ]
  for (const p of candidates) if (existsSync(p)) return p
  for (const dir of (process.env['PATH'] ?? '').split(';')) {
    if (!dir) continue
    const p = path.join(dir.trim(), 'soffice.exe')
    if (existsSync(p)) return p
  }
  return null
}

function converterScript(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'scripts', 'convert.ps1')
    : path.join(app.getAppPath(), 'resources', 'scripts', 'convert.ps1')
}

export async function detectConverters(): Promise<ConverterInfo> {
  const [word, excel, powerPoint, wpsWriter, wpsSpreadsheet, wpsPresentation] = await Promise.all([
    hasProgId('Word.Application'),
    hasProgId('Excel.Application'),
    hasProgId('PowerPoint.Application'),
    hasProgId('KWPS.Application'),
    hasProgId('KET.Application'),
    hasProgId('KWPP.Application')
  ])
  return {
    word,
    excel,
    powerPoint,
    wpsWriter,
    wpsSpreadsheet,
    wpsPresentation,
    libreOffice: findSoffice() !== null
  }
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

/**
 * 通用转换入口：任意可转换文档 → PDF（临时目录）。
 * 引擎选择：显式指定优先，否则按扩展名的优先级表取第一个可用引擎。
 */
export async function convertToPdf(inputPath: string, engineHint?: Engine): Promise<string> {
  const ext = (path.basename(inputPath).toLowerCase().split('.').pop() ?? '')
  const chain = engineHint ? [engineHint] : (EXT_ENGINES[ext] ?? [])
  if (chain.length === 0) {
    throw new Error(`不支持的转换格式：.${ext}`)
  }

  const info = await detectConverters()
  const engine = chain.find((e) => info[e])
  if (!engine) {
    throw new Error(
      `本机没有可转换 .${ext} 的组件（${chain.map((e) => ENGINE_LABEL[e]).join(' / ')}）。` +
        `可安装免费的开源 LibreOffice，或用 Office/WPS 将文件另存为 PDF 后导入。`
    )
  }

  const outDir = path.join(app.getPath('temp'), 'betterprint-convert')
  await mkdir(outDir, { recursive: true })
  const base = path.basename(inputPath).replace(/\.[^.]+$/, '')
  const pdfPath = path.join(outDir, `${base}.pdf`)
  await rm(pdfPath, { force: true })

  try {
    if (engine === 'libreOffice') {
      const soffice = findSoffice()!
      await runWithTimeout(
        spawn(soffice, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, inputPath], {
          stdio: 'ignore',
          windowsHide: true
        })
      )
    } else {
      // 引擎名直接对应 ps1 的 -App 参数（内含 ProgId 与接口族映射）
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
            pdfPath
          ],
          { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
        )
      )
    }

    if (!existsSync(pdfPath)) throw new Error('转换未产生输出文件')
    return pdfPath
  } catch (err) {
    await rm(pdfPath, { force: true }).catch(() => {})
    const reason = err instanceof Error ? err.message : String(err)
    if (reason.includes('TIMEOUT')) {
      throw new Error(`调用 ${ENGINE_LABEL[engine]} 转换超时（90 秒），请关闭正在编辑的该文档后重试`)
    }
    throw new Error(`调用 ${ENGINE_LABEL[engine]} 转换失败：${reason}`)
  }
}

/** 等待进程退出，超时强杀；非零退出时透出 stderr 里的真实原因 */
function runWithTimeout(child: ReturnType<typeof spawn>): Promise<void> {
  return new Promise((resolve, reject) => {
    let errOut = ''
    child.stderr?.on('data', (d: Buffer) => {
      errOut += d.toString()
    })
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('TIMEOUT'))
    }, CONVERT_TIMEOUT_MS)
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) {
        resolve()
      } else {
        const detail = errOut.trim().slice(-300)
        reject(new Error(detail || `进程退出码 ${code}`))
      }
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

/**
 * 渲染进程友好入口：接收文档字节，落盘为临时输入文件 → 转换 → 读取 PDF 字节。
 * 输入与输出临时文件在使用后清理。
 */
export async function convertToPdfBuffer(name: string, data: Uint8Array): Promise<Uint8Array> {
  const safeName = path.basename(name).replace(/[\\/:*?"<>|]/g, '_')
  const tmpDir = path.join(app.getPath('temp'), 'betterprint-convert')
  await mkdir(tmpDir, { recursive: true })
  const inputPath = path.join(tmpDir, safeName)
  await writeFile(inputPath, data)
  try {
    const pdfPath = await convertToPdf(inputPath)
    const pdf = await readFile(pdfPath)
    return new Uint8Array(pdf)
  } finally {
    await rm(inputPath, { force: true }).catch(() => {})
  }
}
