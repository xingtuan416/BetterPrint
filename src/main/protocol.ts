import { protocol } from 'electron'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

const APP_SCHEME = 'app'
const APP_HOST = 'betterprint'
export const PROD_APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`
export const JOB_ASSET_SCHEME = 'bp-job'

const MAX_STAGE_TOTAL_BYTES = 512 * 1024 * 1024 // 512 MB per print job
const MAX_SINGLE_STAGE_IMAGE_BYTES = 32 * 1024 * 1024 // 32 MB per page bitmap
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/

interface PrintStage {
  dir: string
  files: Map<string, string>
  totalBytes: number
  createdAt: number
}

const activePrintStages = new Map<string, PrintStage>()

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bcmap': 'application/octet-stream',
  '.icc': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

/** 必须在 app.whenReady() 之前调用，为生产渲染层与临时打印资源注册安全同源协议 */
export function registerAppSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    },
    {
      scheme: JOB_ASSET_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

/** 将一批打印页面位图分片落盘到任务临时目录，避免突破 Chromium 128 MB Mojo IPC 单消息上限 */
export async function stagePrintImages(stageId: string, images: Record<string, Uint8Array>): Promise<void> {
  if (typeof stageId !== 'string' || !SAFE_ID_RE.test(stageId)) {
    throw new Error('无效的打印任务暂存标识')
  }
  if (!images || typeof images !== 'object') {
    throw new Error('无效的打印图像分片')
  }

  let stage = activePrintStages.get(stageId)
  if (!stage) {
    const dir = path.join(os.tmpdir(), 'betterprint-print', stageId)
    await mkdir(dir, { recursive: true })
    stage = { dir, files: new Map(), totalBytes: 0, createdAt: Date.now() }
    activePrintStages.set(stageId, stage)
  }

  for (const [key, bytes] of Object.entries(images)) {
    if (!SAFE_ID_RE.test(key)) throw new Error('无效的页面图像标识')
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new Error('无效的页面图像字节')
    if (bytes.byteLength > MAX_SINGLE_STAGE_IMAGE_BYTES) throw new Error('单页图像超过大小上限')
    stage.totalBytes += bytes.byteLength
    if (stage.totalBytes > MAX_STAGE_TOTAL_BYTES) {
      await releasePrintStage(stageId)
      throw new Error('打印任务图像总大小超过上限')
    }
    const filePath = path.join(stage.dir, `${key}.jpg`)
    await writeFile(filePath, bytes)
    stage.files.set(key, filePath)
  }
}

/** 为已暂存的打印任务生成专供隐藏打印窗口读取的 bp-job:// URL 映射 */
export function buildStagedImageUrls(stageId: string): Record<string, string> {
  const stage = activePrintStages.get(stageId)
  if (!stage) throw new Error('打印图像暂存任务不存在或已释放')
  const urls: Record<string, string> = {}
  for (const key of stage.files.keys()) {
    urls[key] = `${JOB_ASSET_SCHEME}://print/${encodeURIComponent(stageId)}/${encodeURIComponent(key)}.jpg`
  }
  return urls
}

export async function releasePrintStage(stageId: string): Promise<void> {
  const stage = activePrintStages.get(stageId)
  if (!stage) return
  activePrintStages.delete(stageId)
  await rm(stage.dir, { recursive: true, force: true }).catch(() => {})
}

export async function cleanupAllPrintStages(): Promise<void> {
  const ids = Array.from(activePrintStages.keys())
  await Promise.all(ids.map((id) => releasePrintStage(id)))
}

async function serveFileStream(filePath: string): Promise<Response> {
  try {
    const info = await stat(filePath)
    if (!info.isFile()) return new Response('Not Found', { status: 404 })
    const ext = path.extname(filePath).toLowerCase()
    const mime = MIME_BY_EXT[ext] ?? 'application/octet-stream'
    const stream = Readable.toWeb(createReadStream(filePath)) as unknown as ConstructorParameters<typeof Response>[0]
    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(info.size),
        'Cache-Control': 'no-store'
      }
    })
  } catch {
    return new Response('Not Found', { status: 404 })
  }
}

/** 安装自定义协议处理器：承载生产渲染产物（解决 file:// Worker 与 pdfjs 资产跨域限制）与打印任务位图 */
export function installAppProtocols(): void {
  const rendererRoot = path.resolve(__dirname, '../renderer')

  protocol.handle(APP_SCHEME, async (req) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 })
    }
    let parsed: URL
    try {
      parsed = new URL(req.url)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
    if (parsed.hostname !== APP_HOST) {
      return new Response('Forbidden', { status: 403 })
    }
    let relPath: string
    try {
      relPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '')
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
    if (!relPath) relPath = 'index.html'
    if (relPath.includes('\0')) return new Response('Forbidden', { status: 403 })

    const resolved = path.resolve(rendererRoot, relPath)
    if (resolved !== rendererRoot && !resolved.startsWith(rendererRoot + path.sep)) {
      return new Response('Forbidden', { status: 403 })
    }
    if (!existsSync(resolved)) {
      return new Response('Not Found', { status: 404 })
    }
    return serveFileStream(resolved)
  })

  protocol.handle(JOB_ASSET_SCHEME, async (req) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 })
    }
    let parsed: URL
    try {
      parsed = new URL(req.url)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
    if (parsed.hostname !== 'print') {
      return new Response('Forbidden', { status: 403 })
    }
    const parts = parsed.pathname.replace(/^\/+/, '').split('/')
    if (parts.length !== 2) return new Response('Not Found', { status: 404 })
    let stageId: string
    let fileName: string
    try {
      stageId = decodeURIComponent(parts[0])
      fileName = decodeURIComponent(parts[1])
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
    const key = fileName.replace(/\.jpg$/i, '')
    if (!SAFE_ID_RE.test(stageId) || !SAFE_ID_RE.test(key)) {
      return new Response('Forbidden', { status: 403 })
    }
    const stage = activePrintStages.get(stageId)
    const targetPath = stage?.files.get(key)
    if (!targetPath) return new Response('Not Found', { status: 404 })
    return serveFileStream(targetPath)
  })
}
