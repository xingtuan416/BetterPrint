import { app } from 'electron'
import type { UpdateCheckResult } from '../../shared/ipc'

const LATEST_RELEASE_API = 'https://api.github.com/repos/xingtuan416/BetterPrint/releases/latest'
const REPO_RELEASES_PREFIX = 'https://github.com/xingtuan416/BetterPrint/releases'
const MAX_RESPONSE_BYTES = 512 * 1024
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const NUMERIC_ID_RE = /^\d+$/

interface ParsedSemver {
  valid: boolean
  nums: [number, number, number]
  prerelease: string[]
}

function parseSemver(ver: string): ParsedSemver {
  const m = ver.trim().match(SEMVER_RE)
  if (!m) return { valid: false, nums: [0, 0, 0], prerelease: [] }
  const pre = m[4] ? m[4].split('.').filter(Boolean) : []
  return {
    valid: true,
    nums: [Number(m[1]), Number(m[2]), Number(m[3])],
    prerelease: pre
  }
}

/** 按 SemVer 2.0.0 §11 规范比较版本号（含预发布段逐段数值与 ASCII 比较） */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  for (let i = 0; i < 3; i++) {
    const d = pa.nums[i] - pb.nums[i]
    if (d !== 0) return d
  }
  const aHasPre = pa.prerelease.length > 0
  const bHasPre = pb.prerelease.length > 0
  if (!aHasPre && !bHasPre) return 0
  if (!aHasPre) return 1
  if (!bHasPre) return -1

  const len = Math.max(pa.prerelease.length, pb.prerelease.length)
  for (let i = 0; i < len; i++) {
    const ia = pa.prerelease[i]
    const ib = pb.prerelease[i]
    if (ia === undefined) return -1
    if (ib === undefined) return 1
    if (ia === ib) continue
    const aNum = NUMERIC_ID_RE.test(ia)
    const bNum = NUMERIC_ID_RE.test(ib)
    if (aNum && bNum) return Number(ia) - Number(ib)
    if (aNum) return -1
    if (bNum) return 1
    return ia < ib ? -1 : 1
  }
  return 0
}

function sanitizeReleaseUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return REPO_RELEASES_PREFIX
  try {
    const parsed = new URL(rawUrl)
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'github.com' &&
      parsed.pathname.startsWith('/xingtuan416/BetterPrint/releases')
    ) {
      return parsed.href
    }
  } catch {
    // fallback
  }
  return REPO_RELEASES_PREFIX
}

/** 查询 GitHub 最新 Release 并与当前应用版本比较 */
export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const current = app.getVersion()
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: { 'User-Agent': 'BetterPrint', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15_000)
    })
    if (!res.ok) return { ok: false, message: `GitHub API ${res.status}`, current }
    if (res.url && !res.url.startsWith('https://api.github.com/')) {
      return { ok: false, message: '更新服务重定向至非预期域名', current }
    }
    const text = await res.text()
    if (Buffer.byteLength(text, 'utf-8') > MAX_RESPONSE_BYTES) {
      return { ok: false, message: '更新响应体积异常', current }
    }
    const d = JSON.parse(text) as { tag_name?: unknown; html_url?: unknown } | null
    if (!d || typeof d !== 'object' || typeof d.tag_name !== 'string') {
      return { ok: false, message: '更新响应缺少有效版本号', current }
    }
    const latest = d.tag_name.trim().replace(/^v/i, '')
    if (!parseSemver(latest).valid) {
      return { ok: false, message: `无效的远端版本号：${d.tag_name}`, current }
    }
    return {
      ok: true,
      current,
      latest,
      hasUpdate: compareSemver(latest, current) > 0,
      url: sanitizeReleaseUrl(d.html_url)
    }
  } catch (err) {
    return { ok: false, message: (err as Error).message, current }
  }
}
