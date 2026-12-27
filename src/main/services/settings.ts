import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { OPEN_EXTS_SET } from '../../shared/formats'
import { authorizeFilePaths, isAuthorizedFilePath, isNetworkPath } from '../security'

const MAX_SETTINGS_BYTES = 1024 * 1024 // 1 MB
const RENAME_RETRIES = 4
const RENAME_RETRY_DELAY_MS = 25

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'betterprint-settings.json')
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 过滤并校验最近文件列表：仅保留已授权的本地支持格式，阻断通过 settings:save 注入未授权路径 */
function sanitizeRecentsForSave(raw: unknown): { name: string; path: string }[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: { name: string; path: string }[] = []
  for (const item of raw) {
    if (!isPlainObject(item)) continue
    const p = typeof item.path === 'string' ? item.path.trim() : ''
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : path.basename(p)
    if (!p || isNetworkPath(p) || !path.isAbsolute(p)) continue
    const ext = path.extname(p).toLowerCase()
    if (!OPEN_EXTS_SET.has(ext)) continue
    if (!isAuthorizedFilePath(p)) continue
    const key = process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name, path: p })
    if (out.length >= 10) break
  }
  return out
}

export async function loadSettings(): Promise<unknown> {
  try {
    const parsed = JSON.parse(await readFile(settingsPath(), 'utf-8')) as Record<string, unknown> | null
    if (isPlainObject(parsed) && Array.isArray(parsed.recents)) {
      const validPaths: string[] = []
      const cleanRecents: { name: string; path: string }[] = []
      for (const item of parsed.recents) {
        if (!isPlainObject(item)) continue
        const p = typeof item.path === 'string' ? item.path.trim() : ''
        if (!p || isNetworkPath(p) || !path.isAbsolute(p)) continue
        const ext = path.extname(p).toLowerCase()
        if (!OPEN_EXTS_SET.has(ext)) continue
        // 校验真实路径避免符号链接指向敏感系统文件或 UNC 共享
        try {
          const real = await realpath(p)
          if (isNetworkPath(real) || !OPEN_EXTS_SET.has(path.extname(real).toLowerCase())) continue
          validPaths.push(p, real)
        } catch {
          // 文件暂时不存在时不授权读取，但仍允许用户看到历史记录条目并自行清理
        }
        const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : path.basename(p)
        cleanRecents.push({ name, path: p })
        if (cleanRecents.length >= 10) break
      }
      if (validPaths.length > 0) authorizeFilePaths(validPaths)
      parsed.recents = cleanRecents
    }
    return parsed
  } catch {
    return null
  }
}

// 串行合并写队列：防止并发调用产生临时文件名碰撞、旧写覆盖新写或 Windows rename 锁冲突
let activeWrite: Promise<void> = Promise.resolve()
let queuedSerialized: string | null = null

async function atomicWriteFile(target: string, serialized: string): Promise<boolean> {
  const tmpPath = `${target}.${randomUUID()}.tmp`
  try {
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(tmpPath, serialized, 'utf-8')
    let lastErr: unknown = null
    for (let attempt = 0; attempt < RENAME_RETRIES; attempt++) {
      try {
        await rename(tmpPath, target)
        return true
      } catch (err) {
        lastErr = err
        const code = (err as NodeJS.ErrnoException)?.code
        if ((code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') && attempt < RENAME_RETRIES - 1) {
          await delay(RENAME_RETRY_DELAY_MS * (attempt + 1))
          continue
        }
        throw err
      }
    }
    throw lastErr
  } catch {
    await rm(tmpPath, { force: true }).catch(() => {})
    return false
  }
}

export async function saveSettings(settings: unknown): Promise<boolean> {
  if (!isPlainObject(settings)) return false
  const sanitized: Record<string, unknown> = {
    ...settings,
    recents: sanitizeRecentsForSave(settings.recents)
  }

  let serialized: string
  try {
    serialized = JSON.stringify(sanitized, null, 2)
  } catch {
    return false
  }
  if (!serialized || Buffer.byteLength(serialized, 'utf-8') > MAX_SETTINGS_BYTES) return false

  queuedSerialized = serialized
  let ok = false
  const run = activeWrite.then(async () => {
    const next = queuedSerialized
    if (next === null) {
      ok = true
      return
    }
    queuedSerialized = null
    ok = await atomicWriteFile(settingsPath(), next)
  })
  activeWrite = run.catch(() => {})
  await run
  return ok
}

/** 退出前等待在途设置写入完成，避免 Windows/Linux 窗口关闭立即 app.quit 截断保存 */
export async function flushPendingSettingsSave(): Promise<void> {
  await activeWrite
}
