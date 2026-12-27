import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ScanColorMode,
  ScanDpi,
  ScanEnhancePreset,
  ScannerDevice,
  ScanPaperSource
} from '../../../../shared/ipc'
import { Icon } from '../../components/Icons'
import { MM_PER_INCH, TARGET_LONG_EDGE } from '../../engine/raster'
import { disposeEnhanceWorker, renderEnhancedImage } from '../../engine/scanEnhance'
import { useDocStore, type ScannedCommitPage } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import type { PageItem } from '../../types'
import { Field, Seg, SwitchRow } from '../print/panel/PanelPrimitives'

interface ScannedDraft {
  id: string
  name: string
  rawUrl: string
  wpx: number
  hpx: number
  dpi: number
  /** 本地导入图片标记（物理尺寸按输出位图尺寸折算，避免 12MP 照片算出半米宽） */
  isLocalPhoto?: boolean
  rotation: PageItem['rotation']
}

const ENHANCE_PRESETS: { id: ScanEnhancePreset; name: string; desc: string; swatch: string }[] = [
  { id: 'original', name: '原图', desc: '保留原始画面', swatch: 'orig' },
  { id: 'color-doc', name: '彩色增强', desc: '白底去灰保彩', swatch: 'color' },
  { id: 'bw-doc', name: '纯净黑白', desc: '去阴影锐利字', swatch: 'bw' }
]

const ENHANCE_NAME: Record<ScanEnhancePreset, string> = {
  original: '原图',
  'color-doc': '彩色增强',
  'bw-doc': '纯净黑白'
}

function readImageDimensions(url: string): Promise<{ wpx: number; hpx: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.addEventListener('load', () => resolve({ wpx: img.naturalWidth, hpx: img.naturalHeight }), { once: true })
    img.addEventListener('error', () => reject(new Error('无法解码扫描图片')), { once: true })
    img.src = url
  })
}

let draftSeq = 1

async function cancelActiveScan(): Promise<void> {
  await window.api.scanCancel().catch(() => false)
}

/** 硬件扫描仪直扫 + 实时画质增强工作台（仅打开时挂载，关闭自动销毁状态、Blob URL 与 Worker） */
export function ScanModal() {
  const open = useUiStore((s) => s.scanModalOpen)
  const close = useUiStore((s) => s.closeScanModal)
  if (!open) return null
  return <ScanModalContent close={close} />
}

function ScanModalContent({ close }: { close: () => void }) {
  const toast = useUiStore((s) => s.toast)
  const importScannedPages = useDocStore((s) => s.importScannedPages)

  // 初始为 null，避免 macOS / Linux 首帧闪现 Windows WIA 选项
  const [backend, setBackend] = useState<'wia' | 'sane' | 'unsupported' | null>(null)
  const [devices, setDevices] = useState<ScannerDevice[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [deviceMsg, setDeviceMsg] = useState<string | undefined>(undefined)
  const [deviceErr, setDeviceErr] = useState(false)
  const [loadingDevices, setLoadingDevices] = useState(true)

  const [source, setSource] = useState<ScanPaperSource>('flatbed')
  const [dpi, setDpi] = useState<ScanDpi>(200)
  const [colorMode, setColorMode] = useState<ScanColorMode>('color')
  const [useSystemDialog, setUseSystemDialog] = useState(false)

  const [preset, setPreset] = useState<ScanEnhancePreset>('color-doc')
  const [strength, setStrength] = useState(55)
  const [comparing, setComparing] = useState(false)

  const [drafts, setDrafts] = useState<ScannedDraft[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [enhancingKey, setEnhancingKey] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)

  // 实时增强预览缓存：`${id}:${preset}:${strength}` -> Blob URL
  const previewCache = useRef(new Map<string, string>())
  const rawUrlsRef = useRef(new Set<string>())
  const localInputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const sessionRef = useRef(1)
  const refreshReqRef = useRef(0)
  const [enhancedResult, setEnhancedResult] = useState<{ key: string; url: string } | null>(null)

  const revokeAllDraftResources = useCallback(() => {
    for (const url of rawUrlsRef.current) URL.revokeObjectURL(url)
    rawUrlsRef.current.clear()
    for (const url of previewCache.current.values()) URL.revokeObjectURL(url)
    previewCache.current.clear()
  }, [])

  const cleanupOnUnmount = useCallback(() => {
    sessionRef.current++
    refreshReqRef.current++
    revokeAllDraftResources()
    disposeEnhanceWorker()
  }, [revokeAllDraftResources])

  const runRefreshDevices = useCallback(async () => {
    const reqId = ++refreshReqRef.current
    setLoadingDevices(true)
    setScanError(null)
    try {
      const res = await window.api.listScanners()
      if (refreshReqRef.current !== reqId) return
      setBackend(res.backend)
      setDevices(res.devices)
      setDeviceMsg(res.message)
      setDeviceErr(!res.ok)
      setDeviceId((cur) => {
        if (cur && res.devices.some((d) => d.id === cur)) return cur
        return res.devices[0]?.id ?? ''
      })
    } catch (err) {
      if (refreshReqRef.current !== reqId) return
      setBackend('unsupported')
      setDeviceErr(true)
      setDeviceMsg((err as Error).message || '无法枚举扫描设备')
    } finally {
      if (refreshReqRef.current === reqId) setLoadingDevices(false)
    }
  }, [])

  // 挂载时聚焦对话框并探测扫描设备；卸载时递增 session、取消在途扫描并释放全部 Blob URL 与 Worker
  useEffect(() => {
    modalRef.current?.focus()
    let mounted = true
    const reqId = ++refreshReqRef.current
    void window.api
      .listScanners()
      .then((res) => {
        if (!mounted || refreshReqRef.current !== reqId) return
        setBackend(res.backend)
        setDevices(res.devices)
        setDeviceMsg(res.message)
        setDeviceErr(!res.ok)
        setDeviceId(res.devices[0]?.id ?? '')
      })
      .catch((err) => {
        if (!mounted || refreshReqRef.current !== reqId) return
        setBackend('unsupported')
        setDeviceErr(true)
        setDeviceMsg((err as Error).message || '无法枚举扫描设备')
      })
      .finally(() => {
        if (mounted && refreshReqRef.current === reqId) setLoadingDevices(false)
      })

    return () => {
      mounted = false
      cleanupOnUnmount()
    }
  }, [cleanupOnUnmount])

  // 窗口失焦或鼠标在别处抬起时复位「按住对比原图」状态，避免卡死在原图态
  useEffect(() => {
    if (!comparing) return
    const reset = (): void => setComparing(false)
    window.addEventListener('mouseup', reset)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('mouseup', reset)
      window.removeEventListener('blur', reset)
    }
  }, [comparing])

  // Esc 关闭扫描弹窗
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (!scanning && !committing) close()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [scanning, committing, close])

  const activeDraft = drafts.find((d) => d.id === activeId) ?? drafts[0] ?? null
  const activeDraftId = activeDraft?.id ?? null
  const activeDraftRawUrl = activeDraft?.rawUrl ?? null
  const selectedDevice = devices.find((d) => d.id === deviceId) ?? null
  const feederUnsupported = Boolean(selectedDevice && !selectedDevice.hasFeeder)
  const effectiveSource: ScanPaperSource = feederUnsupported && source === 'feeder' ? 'flatbed' : source
  const enhanceCacheKey =
    activeDraftId && activeDraftRawUrl && preset !== 'original' ? `${activeDraftId}:${preset}:${strength}` : null
  const enhancing = Boolean(enhanceCacheKey && enhancingKey === enhanceCacheKey)

  // 仅依赖 id / rawUrl / preset / strength，避免旋转草稿对象引用变化导致重启 Worker 计算
  useEffect(() => {
    if (!enhanceCacheKey || !activeDraftId || !activeDraftRawUrl) return

    let cancelled = false
    const cached = previewCache.current.get(enhanceCacheKey)
    if (cached) {
      const hitTimer = window.setTimeout(() => {
        if (!cancelled) setEnhancedResult({ key: enhanceCacheKey, url: cached })
      }, 0)
      return () => {
        cancelled = true
        window.clearTimeout(hitTimer)
      }
    }

    const timer = window.setTimeout(() => {
      if (cancelled) return
      setEnhancingKey(enhanceCacheKey)
      void renderEnhancedImage(activeDraftRawUrl, preset, strength, 1100)
        .then((res) => {
          if (cancelled) {
            URL.revokeObjectURL(res.url)
            return
          }
          for (const [k, u] of previewCache.current.entries()) {
            if (k.startsWith(`${activeDraftId}:`) && k !== enhanceCacheKey) {
              URL.revokeObjectURL(u)
              previewCache.current.delete(k)
            }
          }
          previewCache.current.set(enhanceCacheKey, res.url)
          setEnhancedResult({ key: enhanceCacheKey, url: res.url })
        })
        .catch(() => {
          if (!cancelled) setEnhancedResult({ key: enhanceCacheKey, url: activeDraftRawUrl })
        })
        .finally(() => {
          if (!cancelled) setEnhancingKey((cur) => (cur === enhanceCacheKey ? null : cur))
        })
    }, 60)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [enhanceCacheKey, activeDraftId, activeDraftRawUrl, preset, strength])

  const appendImageBlobs = async (
    items: { name: string; blob: Blob; dpi: number; isLocalPhoto?: boolean }[]
  ): Promise<number> => {
    const mySession = sessionRef.current
    const added: ScannedDraft[] = []
    for (const item of items) {
      if (sessionRef.current !== mySession) break
      const rawUrl = URL.createObjectURL(item.blob)
      try {
        const { wpx, hpx } = await readImageDimensions(rawUrl)
        if (sessionRef.current !== mySession) {
          URL.revokeObjectURL(rawUrl)
          break
        }
        rawUrlsRef.current.add(rawUrl)
        added.push({
          id: `scan_${draftSeq++}`,
          name: item.name,
          rawUrl,
          wpx,
          hpx,
          dpi: item.dpi,
          isLocalPhoto: item.isLocalPhoto,
          rotation: 0
        })
      } catch {
        URL.revokeObjectURL(rawUrl)
      }
    }
    if (sessionRef.current !== mySession) {
      for (const d of added) {
        URL.revokeObjectURL(d.rawUrl)
        rawUrlsRef.current.delete(d.rawUrl)
      }
      return 0
    }
    if (added.length > 0) {
      setDrafts((prev) => [...prev, ...added])
      setActiveId(added[added.length - 1].id)
    }
    return added.length
  }

  const doScan = async (): Promise<void> => {
    if (scanning || committing) return
    const mySession = sessionRef.current
    setScanning(true)
    setScanError(null)
    let jobIdToRelease: string | undefined
    try {
      const res = await window.api.scanAcquire({
        deviceId,
        dpi,
        colorMode,
        source: effectiveSource,
        useSystemDialog: backend === 'wia' && useSystemDialog
      })
      jobIdToRelease = res.jobId
      if (sessionRef.current !== mySession) return
      if (res.canceled) {
        toast('info', '已取消扫描')
        return
      }
      if (!res.ok) {
        setScanError(res.message || '扫描失败，请检查扫描仪状态后重试')
        return
      }

      const items: { name: string; blob: Blob; dpi: number }[] = []
      if (res.jobId && res.pageMeta && res.pageMeta.length > 0) {
        for (let i = 0; i < res.pageMeta.length; i++) {
          if (sessionRef.current !== mySession) return
          const pg = await window.api.scanReadPage(res.jobId, i)
          if (!pg) continue
          items.push({
            name: pg.name,
            blob: new Blob([pg.data.slice().buffer as ArrayBuffer], { type: pg.mime || 'image/png' }),
            dpi: pg.dpi ?? dpi
          })
        }
      } else {
        for (const p of res.pages) {
          items.push({
            name: p.name,
            blob: new Blob([p.data.slice().buffer as ArrayBuffer], { type: p.mime || 'image/png' }),
            dpi: p.dpi ?? dpi
          })
        }
      }

      const addedCount = await appendImageBlobs(items)
      if (sessionRef.current !== mySession) return
      if (addedCount > 0) toast('success', `已扫描 ${addedCount} 页`)
      else setScanError('扫描图像解码失败，请重试')
    } catch (err) {
      if (sessionRef.current === mySession) {
        setScanError((err as Error).message || '扫描失败')
      }
    } finally {
      if (jobIdToRelease) void window.api.scanReleaseJob(jobIdToRelease).catch(() => {})
      if (sessionRef.current === mySession) setScanning(false)
    }
  }

  const onImportLocalPhotos = async (files: File[]): Promise<void> => {
    if (files.length === 0 || scanning || committing) return
    setScanError(null)
    const addedCount = await appendImageBlobs(
      files.map((f) => ({ name: f.name, blob: f, dpi: 200, isLocalPhoto: true }))
    )
    if (addedCount > 0) {
      toast('info', `已载入 ${addedCount} 张图片，可切换左侧画质模式实时预览`)
    } else {
      toast('error', '所选图片无法解码，请检查文件格式')
    }
  }

  const rotateActive = (dir: 1 | -1): void => {
    if (!activeDraft || scanning || committing) return
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === activeDraft.id
          ? { ...d, rotation: ((((d.rotation + dir * 90) % 360) + 360) % 360) as PageItem['rotation'] }
          : d
      )
    )
  }

  const removeActive = (): void => {
    if (!activeDraft || scanning || committing) return
    const targetId = activeDraft.id
    URL.revokeObjectURL(activeDraft.rawUrl)
    rawUrlsRef.current.delete(activeDraft.rawUrl)
    for (const [k, u] of previewCache.current.entries()) {
      if (k.startsWith(`${targetId}:`)) {
        URL.revokeObjectURL(u)
        previewCache.current.delete(k)
      }
    }
    setEnhancedResult((cur) => (cur?.key.startsWith(`${targetId}:`) ? null : cur))
    setDrafts((prev) => {
      const idx = prev.findIndex((d) => d.id === targetId)
      const next = prev.filter((d) => d.id !== targetId)
      setActiveId(next.length > 0 ? next[Math.min(idx, next.length - 1)].id : null)
      return next
    })
  }

  const clearDrafts = (): void => {
    if (scanning || committing) return
    sessionRef.current++
    revokeAllDraftResources()
    setDrafts([])
    setActiveId(null)
    setEnhancedResult(null)
    setEnhancingKey(null)
  }

  const commitToQueue = async (): Promise<void> => {
    if (drafts.length === 0 || committing || scanning) return
    setCommitting(true)
    setScanError(null)
    const committed: ScannedCommitPage[] = []
    const commitPreset = preset
    const commitStrength = strength
    try {
      for (const d of drafts) {
        const rendered = await renderEnhancedImage(d.rawUrl, commitPreset, commitStrength, TARGET_LONG_EDGE)
        const baseDpi = d.dpi > 0 ? d.dpi : 200
        const physWpx = d.isLocalPhoto ? rendered.wpx : d.wpx
        const physHpx = d.isLocalPhoto ? rendered.hpx : d.hpx
        committed.push({
          url: rendered.url,
          wpx: rendered.wpx,
          hpx: rendered.hpx,
          wmm: (physWpx * MM_PER_INCH) / baseDpi,
          hmm: (physHpx * MM_PER_INCH) / baseDpi,
          rotation: d.rotation,
          size: rendered.blob.size
        })
      }
      const now = new Date()
      // 避免使用 Windows 非法文件名字符 ":"，防止后续导出 PDF 默认名异常
      const stamp = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`
      const tag = commitPreset === 'original' ? '' : `·${ENHANCE_NAME[commitPreset]}`
      importScannedPages(`扫描文档 ${stamp}${tag}`, committed)
      close()
    } catch (err) {
      for (const item of committed) URL.revokeObjectURL(item.url)
      setScanError(`生成扫描页面失败：${(err as Error).message}`)
    } finally {
      setCommitting(false)
    }
  }

  const locked = scanning || committing
  const canDirectScan = devices.length > 0 || (backend === 'wia' && useSystemDialog)
  const matchedPreviewUrl =
    enhanceCacheKey && enhancedResult && enhancedResult.key === enhanceCacheKey ? enhancedResult.url : null
  const displayUrl = comparing ? activeDraft?.rawUrl : (matchedPreviewUrl ?? activeDraft?.rawUrl)
  const activeIdx = activeDraft ? drafts.findIndex((d) => d.id === activeDraft.id) : -1
  const rotatedSideways = activeDraft ? activeDraft.rotation === 90 || activeDraft.rotation === 270 : false

  return (
    <div
      className="scan-mask"
      onClick={() => !locked && close()}
      role="dialog"
      aria-modal="true"
      aria-label="扫描文档"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="scan-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ outline: 'none' }}
      >
        <div className="scan-head">
          <span className="scan-head-icon">
            <Icon name="scan" size={17} />
          </span>
          <h3>扫描文档</h3>
          <span className="scan-backend-pill">
            {backend === null
              ? '检测扫描驱动…'
              : backend === 'wia'
                ? 'Windows WIA 直扫'
                : backend === 'sane'
                  ? 'SANE 扫描驱动'
                  : '本地扫描增强'}
          </span>
          <div className="spacer" />
          <button
            type="button"
            className="scan-close"
            onClick={close}
            disabled={locked}
            title="关闭扫描窗口（Esc）"
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="scan-body">
          <div className="scan-sidebar">
            <div className="scan-section">
              <div className="scan-sec-head">
                <span>扫描仪设备</span>
                <button
                  type="button"
                  className="scan-refresh-btn"
                  onClick={() => void runRefreshDevices()}
                  disabled={loadingDevices || locked}
                  title="重新检测已连接的扫描仪或一体机"
                >
                  <Icon name="refresh" size={11} className={loadingDevices ? 'spinning' : undefined} />
                  {loadingDevices ? '检测中…' : '刷新设备'}
                </button>
              </div>

              {devices.length > 0 ? (
                <Field label="选择设备">
                  <select
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    disabled={locked}
                    style={{ width: '100%' }}
                  >
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <div className={`scan-dev-status ${deviceErr ? 'err' : ''}`}>
                  <Icon name={deviceErr ? 'alert' : 'info'} size={14} />
                  <span>{loadingDevices ? '正在检测本机扫描仪…' : deviceMsg || '未检测到已连接的扫描仪'}</span>
                </div>
              )}

              <Field label="进纸方式" value={feederUnsupported ? '仅支持平板单页' : undefined}>
                <Seg
                  value={effectiveSource}
                  options={[
                    { v: 'flatbed' as const, label: '平板单页', title: '扫完 1 页后翻页再点「继续扫描下一页」' },
                    {
                      v: 'feeder' as const,
                      label: '输稿器连扫',
                      disabled: feederUnsupported,
                      title: feederUnsupported
                        ? '当前选中的扫描仪未检测到自动输稿器（ADF）'
                        : '适合带自动进纸器（ADF）的一体机一次连扫多页'
                    }
                  ]}
                  onChange={setSource}
                  disabled={locked || (backend === 'wia' && useSystemDialog)}
                />
              </Field>

              <Field label="扫描清晰度（DPI）">
                <Seg
                  value={dpi}
                  options={[
                    { v: 150 as const, label: '150 快速', title: '速度快，适合一般文字预览' },
                    { v: 200 as const, label: '200 推荐', title: '清晰度与速度均衡，匹配 A4 打印精度' },
                    { v: 300 as const, label: '300 高清', title: '适合小字试卷、精印教材与存档' }
                  ]}
                  onChange={setDpi}
                  disabled={locked || (backend === 'wia' && useSystemDialog)}
                />
              </Field>

              <Field label="硬件采集色彩">
                <Seg
                  value={colorMode}
                  options={[
                    { v: 'color' as const, label: '彩色' },
                    { v: 'gray' as const, label: '灰度' },
                    { v: 'bw' as const, label: '黑白' }
                  ]}
                  onChange={setColorMode}
                  disabled={locked}
                />
              </Field>

              {backend === 'wia' && (
                <SwitchRow
                  label="改用 Windows 原生扫描框"
                  title="若某些一体机驱动不支持程序直接传参，开启后调用系统自带扫描弹窗"
                  on={useSystemDialog}
                  onChange={(v) => !locked && setUseSystemDialog(v)}
                />
              )}

              {scanError && (
                <div className="scan-dev-status err">
                  <Icon name="alert" size={14} />
                  <span>{scanError}</span>
                </div>
              )}

              <button
                type="button"
                className="scan-action-btn"
                onClick={() => void doScan()}
                disabled={locked || !canDirectScan}
              >
                {scanning ? (
                  <>
                    <span className="scan-mini-spinner" />
                    正在扫描，请稍候…
                  </>
                ) : (
                  <>
                    <Icon name="scan" size={15} />
                    {drafts.length === 0 ? '开始扫描' : '继续扫描下一页'}
                  </>
                )}
              </button>

              {scanning && (
                <button type="button" className="wiz-btn ghost" onClick={() => void cancelActiveScan()}>
                  中止当前扫描
                </button>
              )}
            </div>

            <div className="scan-section">
              <div className="scan-sec-head">
                <span>画质增强（实时预览）</span>
              </div>

              <div className="enhance-grid">
                {ENHANCE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`enhance-card ${preset === p.id ? 'active' : ''}`}
                    disabled={committing}
                    onClick={() => setPreset(p.id)}
                  >
                    <span className={`ec-swatch ${p.swatch}`} />
                    <b>{p.name}</b>
                    <span>{p.desc}</span>
                  </button>
                ))}
              </div>

              {preset !== 'original' && (
                <Field label="去底与锐化强度" value={`${strength}%`}>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={strength}
                    disabled={committing}
                    onChange={(e) => setStrength(Number(e.target.value))}
                    title="调高可更彻底去除书脊阴影、纸纹和背面透字；过高可能让极浅铅笔字变淡"
                  />
                </Field>
              )}
            </div>
          </div>

          <div className="scan-stage-col">
            <div className="scan-preview-area">
              {(scanning || enhancing) && (
                <div className="scan-progress-pill">
                  <Icon name="scan" size={13} />
                  {scanning ? '正在从扫描仪读取图像…' : '正在计算扫描画质增强…'}
                </div>
              )}

              {!activeDraft ? (
                <div className="scan-empty-box">
                  <div className="scan-empty-icon">
                    <Icon name="scan" size={26} />
                  </div>
                  <h4>放好纸质文档，即可开始扫描</h4>
                  <p>扫完会自动呈现预览；可连续扫多页，实时切换「彩色增强」或「纯净黑白」去阴影漂白纸底。</p>
                  <ol className="scan-empty-steps">
                    <li>1. 将书页或试卷放进扫描仪平板或输稿器</li>
                    <li>2. 点击左侧「开始扫描」（扫完可反复点「继续扫描下一页」）</li>
                    <li>3. 选好满意的画质增强效果，一键加入打印队列进行双面打印</li>
                  </ol>
                  <button
                    type="button"
                    className="scan-local-link"
                    disabled={locked}
                    onClick={() => localInputRef.current?.click()}
                  >
                    手头没有扫描仪？也可以从本地选图体验扫描增强 →
                  </button>
                </div>
              ) : (
                <>
                  <div className="scan-canvas-frame">
                    <span className={`scan-compare-tag ${!comparing && preset !== 'original' ? 'enhanced' : ''}`}>
                      {comparing ? '原图对比中' : `当前效果：${ENHANCE_NAME[preset]}`}
                    </span>
                    {displayUrl && (
                      <img
                        className="scan-preview-img"
                        src={displayUrl}
                        alt={`扫描第 ${activeIdx + 1} 页`}
                        draggable={false}
                        style={{
                          transform: `rotate(${activeDraft.rotation}deg)`,
                          maxWidth: rotatedSideways ? 'calc(100cqh - 16px)' : '100%',
                          maxHeight: rotatedSideways ? 'calc(100cqw - 16px)' : '100%'
                        }}
                      />
                    )}
                  </div>
                  <div className="scan-page-bar">
                    <span style={{ padding: '0 4px', fontVariantNumeric: 'tabular-nums' }}>
                      第 {activeIdx + 1} / {drafts.length} 页
                    </span>
                    <span className="spb-sep" />
                    {preset !== 'original' && (
                      <>
                        <button
                          type="button"
                          className={comparing ? 'active' : ''}
                          onMouseDown={() => setComparing(true)}
                          onMouseUp={() => setComparing(false)}
                          onMouseLeave={() => setComparing(false)}
                          title="按住鼠标对比扫描原图，松开恢复增强效果"
                        >
                          <Icon name="eye" size={13} />
                          按住对比原图
                        </button>
                        <span className="spb-sep" />
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-only"
                      disabled={locked}
                      onClick={() => rotateActive(-1)}
                      title="向左旋转 90°"
                    >
                      <Icon name="rotateCcw" size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-only"
                      disabled={locked}
                      onClick={() => rotateActive(1)}
                      title="向右旋转 90°"
                    >
                      <Icon name="rotateCw" size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-only danger"
                      disabled={locked}
                      onClick={removeActive}
                      title="删除这一扫描页"
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </>
              )}
            </div>

            {drafts.length > 0 && (
              <div className="scan-strip">
                {drafts.map((d, i) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`scan-thumb ${d.id === activeDraft?.id ? 'active' : ''}`}
                    onClick={() => setActiveId(d.id)}
                    title={`查看第 ${i + 1} 页`}
                  >
                    <img
                      src={d.rawUrl}
                      alt={`第 ${i + 1} 页`}
                      draggable={false}
                      style={d.rotation !== 0 ? { transform: `rotate(${d.rotation}deg)` } : undefined}
                    />
                    <span className="st-num">{i + 1}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="scan-thumb-add"
                  onClick={() => (canDirectScan ? void doScan() : localInputRef.current?.click())}
                  disabled={locked}
                  title={canDirectScan ? '继续从扫描仪扫描下一页' : '追加本地图片到扫描队列'}
                >
                  <Icon name="plus" size={16} />
                  <span>{canDirectScan ? '扫下一页' : '继续选图'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="scan-foot">
          <span className="scan-foot-meta">
            {drafts.length > 0 ? (
              <>
                已扫描 <b>{drafts.length}</b> 页 · 导出画质：<b>{ENHANCE_NAME[preset]}</b>
              </>
            ) : (
              '支持平板逐页连扫与输稿器批量扫描，全部画质处理均在本机离线完成'
            )}
          </span>
          <div className="spacer" />
          {drafts.length > 0 && (
            <button type="button" className="wiz-btn ghost" onClick={clearDrafts} disabled={locked}>
              清空重扫
            </button>
          )}
          <button type="button" className="wiz-btn ghost" onClick={close} disabled={locked}>
            取消
          </button>
          <button
            type="button"
            className="wiz-btn primary"
            onClick={() => void commitToQueue()}
            disabled={drafts.length === 0 || locked}
          >
            <Icon name="check" size={15} />
            {committing ? '正在处理入队…' : `加入打印队列${drafts.length > 0 ? `（${drafts.length} 页）` : ''}`}
          </button>
        </div>

        <input
          ref={localInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            void onImportLocalPhotos(files)
          }}
        />
      </div>
    </div>
  )
}
