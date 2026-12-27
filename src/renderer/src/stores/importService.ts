import { getFileExt, OFFICE_CONVERT_EXTS } from '../../../shared/formats'
import { loadDocument } from '../engine/loaders'
import { unpinPdfSource } from '../engine/loaders/store'
import type { PageItem, SourceFile } from '../types'
import { useUiStore } from './uiStore'

export interface ImportItem {
  name: string
  path?: string
  data: Uint8Array
  size: number
}

export interface DocSnapshot {
  sources: SourceFile[]
  pages: PageItem[]
}

export interface ImportProgress {
  label: string
  current: number
  total: number
}

interface ImportStoreSlice extends DocSnapshot {
  selectedIds: string[]
  past: DocSnapshot[]
  future: DocSnapshot[]
  importing: ImportProgress | null
}

const OFFICE_EXT_SET = new Set<string>(OFFICE_CONVERT_EXTS)

/** 全文档异步导入/插入/替换共享串行队列，杜绝并发竞态与导入遮罩提前关闭 */
let importChain: Promise<void> = Promise.resolve()

export function enqueueDocTask(task: () => Promise<void>): Promise<void> {
  const next = importChain.then(task, task)
  importChain = next.catch(() => {})
  return next
}

type ImportSetter = (
  updater: Partial<ImportStoreSlice> | ((cur: ImportStoreSlice) => Partial<ImportStoreSlice>)
) => void

/** 批量导入核心执行体（要求已在 enqueueDocTask 中运行） */
export async function executeBatchImport(
  set: ImportSetter,
  get: () => ImportStoreSlice,
  items: ImportItem[],
  historyLimit: number
): Promise<void> {
  if (items.length === 0) return

  const ui = useUiStore.getState()
  const initial = get()
  const officeConvert = ui.appPrefs.useOfficeConvert

  // 既有任务去重 + 批次内去重（路径 + 文件大小）
  const existingKeys = new Set(
    initial.sources.filter((s0) => s0.path).map((s0) => `${s0.path}::${s0.size}`)
  )
  const batchSeen = new Set<string>()
  const fresh: ImportItem[] = []
  let skippedDupCount = 0

  for (const it of items) {
    if (it.path) {
      const k = `${it.path}::${it.size}`
      if (existingKeys.has(k) || batchSeen.has(k)) {
        skippedDupCount++
        continue
      }
      batchSeen.add(k)
    }
    fresh.push(it)
  }

  if (fresh.length === 0) {
    ui.toast('info', '所选文件已在当前任务中，未重复导入')
    return
  }

  set({ importing: { label: '准备导入…', current: 0, total: fresh.length } })
  const addedSources: SourceFile[] = []
  const addedPages: PageItem[] = []
  const pinnedSourceIds: string[] = []
  const failed: string[] = []

  try {
    for (let i = 0; i < fresh.length; i++) {
      const item = fresh[i]
      const ext = getFileExt(item.name)
      const needsConvert = OFFICE_EXT_SET.has(ext) || (ext === 'docx' && officeConvert)
      set({
        importing: {
          label: needsConvert ? `正在调用本机办公组件转换 ${item.name}（可能需要数十秒）` : `正在渲染 ${item.name}`,
          current: i,
          total: fresh.length
        }
      })
      try {
        const { kind, pages: filePages } = await loadDocument(item.name, item.data, { officeConvert })
        if (filePages.length === 0) {
          failed.push(`${item.name}：未解析到任何页面`)
          continue
        }
        if (kind === 'pdf') pinnedSourceIds.push(filePages[0].sourceId)
        const source: SourceFile = {
          id: filePages[0].sourceId,
          name: item.name,
          path: item.path,
          kind,
          size: item.size,
          pageIds: filePages.map((p) => p.id)
        }
        addedSources.push(source)
        addedPages.push(...filePages)
        if (item.path) useUiStore.getState().addRecent(item.path, item.name)
      } catch (err) {
        console.error('[import] 导入失败:', item.name, (err as Error).message)
        failed.push(`${item.name}：${(err as Error).message}`)
      }
    }

    if (addedPages.length > 0) {
      let wasEmptyAtCommit = false
      set((cur) => {
        wasEmptyAtCommit = cur.pages.length === 0
        const snap: DocSnapshot = { sources: cur.sources, pages: cur.pages }
        return {
          past: [...cur.past, snap].slice(-historyLimit),
          future: [],
          sources: [...cur.sources, ...addedSources],
          pages: [...cur.pages, ...addedPages],
          importing: null,
          selectedIds: wasEmptyAtCommit ? addedPages.map((p) => p.id) : cur.selectedIds
        }
      })
      const latestUi = useUiStore.getState()
      latestUi.toast('success', `已导入 ${addedSources.length} 个文件，共 ${addedPages.length} 页`)
      // 扫描弹窗开启时不抢占焦点以免打断未入队草稿
      if (wasEmptyAtCommit && latestUi.appPrefs.autoWizard && !latestUi.scanModalOpen) {
        latestUi.openPrintPreview(true)
      }
    } else {
      set({ importing: null })
    }

    for (const msg of failed) useUiStore.getState().toast('error', msg)
    if (skippedDupCount > 0) useUiStore.getState().toast('info', `${skippedDupCount} 个文件已在任务中，已跳过`)
  } finally {
    // 解除本次批次在途 PDF 源字节 pin 锁（已入库页面会由 docStore 引用继续保活）
    for (const sid of pinnedSourceIds) unpinPdfSource(sid)
    if (get().importing) set({ importing: null })
  }
}
