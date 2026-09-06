import { create } from 'zustand'
import type { PageItem, SourceFile } from '../types'
import { loadDocument } from '../engine/loaders'
import { useUiStore } from './uiStore'

interface Snapshot {
  sources: SourceFile[]
  pages: PageItem[]
}

interface ImportProgress {
  label: string
  current: number
  total: number
}

interface DocState extends Snapshot {
  selectedIds: string[]
  /** 交换模式总开关 */
  swapMode: boolean
  /** 交换模式：第一次点击记录的页面 */
  swapFirstId: string | null
  /** 拖拽排序的落点指示 */
  dropTarget: { id: string; pos: 'before' | 'after' } | null
  lastSelectedId: string | null
  importing: ImportProgress | null
  past: Snapshot[]
  future: Snapshot[]

  importPaths(paths: string[]): Promise<void>
  importDroppedFiles(files: File[]): Promise<void>
  clearAll(): void
  removeSource(sourceId: string): void
  removePages(ids: string[]): void
  rotate(ids: string[], dir: 1 | -1): void
  /** 进入交换模式：依次点选两页互换位置 */
  startSwapMode(): void
  exitSwapMode(): void
  handleSwapClick(pageId: string): void
  replacePage(pageId: string, file: File): Promise<void>
  insertAfter(anchorId: string | null, files: File[]): Promise<void>
  movePage(pageId: string, dir: -1 | 1): void
  reorder(dragId: string, targetId: string, pos: 'before' | 'after'): void
  moveToEdge(pageId: string, edge: 'start' | 'end'): void
  select(pageId: string, opts: { ctrl?: boolean; shift?: boolean; toggle?: boolean }): void
  selectAll(): void
  clearSelection(): void
  undo(): void
  redo(): void
}

const HISTORY_LIMIT = 50

/**
 * Blob URL 回收：页面位图只被「当前页面列表 + 撤销/重做历史」引用，
 * 每次状态变化后对比引用集合，释放不再被引用的位图，防止长会话内存增长。
 */
function referencedUrls(state: { pages: PageItem[]; past: Snapshot[]; future: Snapshot[] }): Set<string> {
  const refs = new Set<string>()
  for (const p of state.pages) refs.add(p.url)
  for (const snap of state.past) for (const p of snap.pages) refs.add(p.url)
  for (const snap of state.future) for (const p of snap.pages) refs.add(p.url)
  return refs
}

let knownBlobUrls: Set<string> | null = null


function snapshot(state: DocState): Snapshot {
  return { sources: state.sources, pages: state.pages }
}

/** 深拷贝快照（页面位图 URL 是共享字符串，成本低） */
function cloneSnapshot(s: Snapshot): Snapshot {
  return {
    sources: s.sources.map((x) => ({ ...x, pageIds: [...x.pageIds] })),
    pages: s.pages.map((x) => ({ ...x }))
  }
}

export const useDocStore = create<DocState>((set, get) => ({
  sources: [],
  pages: [],
  selectedIds: [],
  swapMode: false,
  swapFirstId: null,
  dropTarget: null,
  lastSelectedId: null,
  importing: null,
  past: [],
  future: [],

  // ── 导入 ────────────────────────────────────────────────
  importPaths: async (paths) => {
    if (paths.length === 0) return
    const items: { name: string; path?: string; data: Uint8Array; size: number }[] = []
    for (const p of paths) {
      try {
        const res = await window.api.readFile(p)
        items.push({ name: res.name, path: res.path, data: res.data, size: res.size })
      } catch (err) {
        useUiStore.getState().toast('error', `读取失败：${p}（${(err as Error).message}）`)
      }
    }
    await importItems(set, get, items)
  },

  importDroppedFiles: async (files) => {
    const items: { name: string; path?: string; data: Uint8Array; size: number }[] = []
    for (const f of files) {
      try {
        const data = new Uint8Array(await f.arrayBuffer())
        items.push({ name: f.name, path: window.api.pathForFile(f) || undefined, data, size: f.size })
      } catch (err) {
        useUiStore.getState().toast('error', `读取失败：${f.name}（${(err as Error).message}）`)
      }
    }
    await importItems(set, get, items)
  },

  clearAll: () => {
    const state = get()
    if (state.pages.length === 0) return
    const s = snapshot(state)
    set({
      past: [...state.past, s].slice(-HISTORY_LIMIT),
      future: [],
      sources: [],
      pages: [],
      selectedIds: [],
      swapFirstId: null,
      lastSelectedId: null
    })
    useUiStore.getState().toast('info', '已清空全部页面')
  },

  removeSource: (sourceId) => {
    const state = get()
    const source = state.sources.find((x) => x.id === sourceId)
    if (!source) return
    const s = snapshot(state)
    set({
      past: [...state.past, s].slice(-HISTORY_LIMIT),
      future: [],
      sources: state.sources.filter((x) => x.id !== sourceId),
      pages: state.pages.filter((p) => p.sourceId !== sourceId),
      selectedIds: state.selectedIds.filter((id) => !source.pageIds.includes(id))
    })
  },

  // ── 编辑 ────────────────────────────────────────────────
  removePages: (ids) => {
    const state = get()
    if (ids.length === 0) return
    const s = snapshot(state)
    const idSet = new Set(ids)
    set({
      past: [...state.past, s].slice(-HISTORY_LIMIT),
      future: [],
      pages: state.pages.filter((p) => !idSet.has(p.id)),
      selectedIds: state.selectedIds.filter((id) => !idSet.has(id)),
      swapFirstId: state.swapFirstId && idSet.has(state.swapFirstId) ? null : state.swapFirstId
    })
    // 同步来源文件的 pageIds
    const sources = get().sources
      .map((src) => ({ ...src, pageIds: src.pageIds.filter((id) => !idSet.has(id)) }))
      .filter((src) => src.pageIds.length > 0)
    set({ sources })
  },

  rotate: (ids, dir) => {
    const state = get()
    if (ids.length === 0) return
    const s = snapshot(state)
    const idSet = new Set(ids)
    set({
      past: [...state.past, s].slice(-HISTORY_LIMIT),
      future: [],
      pages: state.pages.map((p) =>
        idSet.has(p.id) ? { ...p, rotation: (((p.rotation + dir * 90) % 360 + 360) % 360) as PageItem['rotation'] } : p
      )
    })
  },

  startSwapMode: () => set({ swapMode: true, swapFirstId: null, selectedIds: [] }),

  exitSwapMode: () => set({ swapMode: false, swapFirstId: null }),

  handleSwapClick: (pageId) => {
    const state = get()
    if (!state.swapMode) {
      state.select(pageId, {})
      return
    }
    if (state.swapFirstId === null) {
      set({ swapFirstId: pageId, selectedIds: [pageId], lastSelectedId: pageId })
      return
    }
    if (state.swapFirstId === pageId) {
      set({ swapFirstId: null })
      return
    }
    // 执行互换
    const s = snapshot(state)
    const pages = [...state.pages]
    const a = pages.findIndex((p) => p.id === state.swapFirstId)
    const b = pages.findIndex((p) => p.id === pageId)
    if (a === -1 || b === -1) return
    ;[pages[a], pages[b]] = [pages[b], pages[a]]
    set({
      past: [...state.past, s].slice(-HISTORY_LIMIT),
      future: [],
      pages,
      swapFirstId: null,
      selectedIds: []
    })
    useUiStore.getState().toast('success', '页面交换完成（交换模式仍开启，可继续）')
  },

  replacePage: async (pageId, file) => {
    const state = get()
    const index = state.pages.findIndex((p) => p.id === pageId)
    if (index === -1) return
    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const { kind, pages: newPages } = await loadDocument(file.name, data, {
        officeConvert: useUiStore.getState().appPrefs.useOfficeConvert
      })
      const replacement = newPages[0]
      const source: SourceFile = {
        id: replacement.sourceId,
        name: file.name,
        kind,
        size: file.size,
        pageIds: [state.pages[index].id]
      }
      const s = snapshot(state)
      const pages = [...state.pages]
      pages[index] = { ...state.pages[index], ...replacement, id: state.pages[index].id }
      set({
        past: [...state.past, s].slice(-HISTORY_LIMIT),
        future: [],
        pages,
        sources: [...state.sources, source]
      })
      useUiStore.getState().toast('success', `已用「${file.name}」替换该页`)
    } catch (err) {
      useUiStore.getState().toast('error', `替换失败：${(err as Error).message}`)
    }
  },

  insertAfter: async (anchorId, files) => {
    const state = get()
    try {
      const items: { name: string; data: Uint8Array }[] = []
      for (const f of files) {
        items.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })
      }
      const s = snapshot(state)
      const newSources: SourceFile[] = []
      const newPages: PageItem[] = []
      for (const item of items) {
        const { kind, pages } = await loadDocument(item.name, item.data, {
          officeConvert: useUiStore.getState().appPrefs.useOfficeConvert
        })
        newSources.push({
          id: pages[0].sourceId,
          name: item.name,
          kind,
          size: 0,
          pageIds: pages.map((p) => p.id)
        })
        newPages.push(...pages)
      }
      const anchorIndex = anchorId ? state.pages.findIndex((p) => p.id === anchorId) : state.pages.length - 1
      const insertAt = anchorIndex + 1
      const pages = [...state.pages]
      pages.splice(insertAt, 0, ...newPages)
      set({
        past: [...state.past, s].slice(-HISTORY_LIMIT),
        future: [],
        pages,
        sources: [...state.sources, ...newSources],
        selectedIds: newPages.map((p) => p.id)
      })
      useUiStore.getState().toast('success', `已插入 ${newPages.length} 页`)
    } catch (err) {
      useUiStore.getState().toast('error', `插入失败：${(err as Error).message}`)
    }
  },

  movePage: (pageId, dir) => {
    const state = get()
    const index = state.pages.findIndex((p) => p.id === pageId)
    const target = index + dir
    if (index === -1 || target < 0 || target >= state.pages.length) return
    const s = snapshot(state)
    const pages = [...state.pages]
    ;[pages[index], pages[target]] = [pages[target], pages[index]]
    set({ past: [...state.past, s].slice(-HISTORY_LIMIT), future: [], pages })
  },

  reorder: (dragId, targetId, pos) => {
    const state = get()
    if (dragId === targetId) return
    const from = state.pages.findIndex((p) => p.id === dragId)
    if (from === -1) return
    const s = snapshot(state)
    const pages = [...state.pages]
    const [moved] = pages.splice(from, 1)
    let to = pages.findIndex((p) => p.id === targetId)
    if (to === -1) return
    if (pos === 'after') to += 1
    pages.splice(to, 0, moved)
    set({ past: [...state.past, s].slice(-HISTORY_LIMIT), future: [], pages, dropTarget: null })
  },

  moveToEdge: (pageId, edge) => {
    const state = get()
    const index = state.pages.findIndex((p) => p.id === pageId)
    if (index === -1) return
    const s = snapshot(state)
    const pages = [...state.pages]
    const [moved] = pages.splice(index, 1)
    if (edge === 'start') pages.unshift(moved)
    else pages.push(moved)
    set({ past: [...state.past, s].slice(-HISTORY_LIMIT), future: [], pages })
  },

  // ── 选择 ────────────────────────────────────────────────
  select: (pageId, opts) => {
    const state = get()
    if (opts.shift && state.lastSelectedId) {
      const a = state.pages.findIndex((p) => p.id === state.lastSelectedId)
      const b = state.pages.findIndex((p) => p.id === pageId)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        const range = state.pages.slice(lo, hi + 1).map((p) => p.id)
        set({ selectedIds: range })
        return
      }
    }
    if (opts.ctrl) {
      const exists = state.selectedIds.includes(pageId)
      set({
        selectedIds: exists ? state.selectedIds.filter((id) => id !== pageId) : [...state.selectedIds, pageId],
        lastSelectedId: pageId
      })
      return
    }
    // 普通点击：若该页是当前唯一选中页，则再次点击取消选择
    if (opts.toggle && state.selectedIds.length === 1 && state.selectedIds[0] === pageId) {
      set({ selectedIds: [], lastSelectedId: null })
      return
    }
    set({ selectedIds: [pageId], lastSelectedId: pageId })
  },

  selectAll: () => set({ selectedIds: get().pages.map((p) => p.id) }),
  clearSelection: () => set({ selectedIds: [] }),

  // ── 撤销/重做 ───────────────────────────────────────────
  undo: () => {
    const state = get()
    const prev = state.past[state.past.length - 1]
    if (!prev) return
    set({
      past: state.past.slice(0, -1),
      future: [...state.future, snapshot(state)].slice(-HISTORY_LIMIT),
      sources: prev.sources,
      pages: prev.pages,
      selectedIds: prev.pages.filter((p) => state.selectedIds.some((s0) => s0 === p.id)).map((p) => p.id),
      swapFirstId: null
    })
  },

  redo: () => {
    const state = get()
    const next = state.future[state.future.length - 1]
    if (!next) return
    set({
      future: state.future.slice(0, -1),
      past: [...state.past, snapshot(state)].slice(-HISTORY_LIMIT),
      sources: next.sources,
      pages: next.pages,
      selectedIds: [],
      swapFirstId: null
    })
  }
}))

/** 导入公共实现（对话框 / 拖拽共用） */
async function importItems(
  set: (partial: Partial<DocState>) => void,
  get: () => DocState,
  items: { name: string; path?: string; data: Uint8Array; size: number }[]
): Promise<void> {
  if (items.length === 0) return
  const ui = useUiStore.getState()
  const state = get()
  /** 导入前任务是否为空（决定导入后是否自动弹向导） */
  const wasEmpty = state.pages.length === 0
  const officeConvert = ui.appPrefs.useOfficeConvert

  // 重复导入检测（路径+大小）
  const dupSet = new Set(
    state.sources.filter((s0) => s0.path && items.some((it) => it.path === s0.path && it.size === s0.size)).map((s0) => s0.path)
  )
  const fresh = items.filter((it) => !(it.path && dupSet.has(it.path)))
  if (fresh.length === 0) {
    ui.toast('info', '所选文件已在当前任务中，未重复导入')
    return
  }

  set({ importing: { label: '准备导入…', current: 0, total: fresh.length } })
  const s = snapshot(state)
  const past = [...state.past, s].slice(-HISTORY_LIMIT)
  const sources = [...state.sources]
  const pages = [...state.pages]
  const addedSources: SourceFile[] = []
  const addedPages: PageItem[] = []
  const failed: string[] = []

  for (let i = 0; i < fresh.length; i++) {
    const item = fresh[i]
    // doc/xls/ppt 及开启精确渲染的 docx 需要本机组件转换，耗时较长
    const needsConvert = /\.(doc|xls|xlsx|ppt|pptx)$/i.test(item.name) || (/\.docx$/i.test(item.name) && officeConvert)
    set({
      importing: {
        label: needsConvert ? `正在调用本机 Office/WPS 转换 ${item.name}（可能需要数十秒）` : `正在渲染 ${item.name}`,
        current: i,
        total: fresh.length
      }
    })
    try {
      const { kind, pages: filePages } = await loadDocument(item.name, item.data, { officeConvert })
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
      sources.push(source)
      pages.push(...filePages)
      if (item.path) ui.addRecent(item.path, item.name)
    } catch (err) {
      failed.push(`${item.name}：${(err as Error).message}`)
    }
  }

  set({
    past,
    future: [],
    sources,
    pages,
    importing: null,
    selectedIds: addedPages.length > 0 && state.pages.length === 0 ? addedPages.map((p) => p.id) : state.selectedIds
  })

  if (addedPages.length > 0) {
    const fileCount = addedSources.length
    ui.toast('success', `已导入 ${fileCount} 个文件，共 ${addedPages.length} 页`)
    // 拖入即向导：空任务首次导入后直接进入双面向导
    if (wasEmpty && ui.appPrefs.autoWizard) ui.openPrintPreview(true)
  }
  for (const msg of failed) ui.toast('error', msg)
  if (dupSet.size > 0) ui.toast('info', `${dupSet.size} 个文件已在任务中，已跳过`)
}

// 状态订阅：统一做 Blob 回收（选择等无关变化时集合不变，开销可忽略）
useDocStore.subscribe((state) => {
  const refs = referencedUrls(state)
  if (knownBlobUrls) {
    for (const url of knownBlobUrls) {
      if (!refs.has(url)) URL.revokeObjectURL(url)
    }
  }
  knownBlobUrls = refs
})
