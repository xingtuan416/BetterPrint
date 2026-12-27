import { create } from 'zustand'
import { loadDocument } from '../engine/loaders'
import { nextId, prunePdfSources, unpinPdfSource } from '../engine/loaders/store'
import { computeReorderedPages } from '../features/pages/reorderPages'
import type { PageItem, SourceFile } from '../types'
import { createAssetGc } from './assetGc'
import { enqueueDocTask, executeBatchImport, type DocSnapshot, type ImportItem, type ImportProgress } from './importService'
import { useUiStore } from './uiStore'

export interface ScannedCommitPage {
  url: string
  wpx: number
  hpx: number
  wmm: number
  hmm: number
  rotation: PageItem['rotation']
  size: number
}

interface DocState extends DocSnapshot {
  selectedIds: string[]
  swapMode: boolean
  swapFirstId: string | null
  dropTarget: { id: string; pos: 'before' | 'after' } | null
  lastSelectedId: string | null
  importing: ImportProgress | null
  past: DocSnapshot[]
  future: DocSnapshot[]

  importPaths(paths: string[]): Promise<void>
  importDroppedFiles(files: File[]): Promise<void>
  importScannedPages(sourceName: string, items: ScannedCommitPage[]): void
  clearAll(): void
  removeSource(sourceId: string): void
  removePages(ids: string[]): void
  rotate(ids: string[], dir: 1 | -1): void
  startSwapMode(): void
  exitSwapMode(): void
  handleSwapClick(pageId: string): void
  replacePage(pageId: string, file: File): Promise<void>
  insertAfter(anchorId: string | null, files: File[]): Promise<void>
  movePage(pageId: string, dir: -1 | 1): void
  reorder(dragIds: string | string[], targetId: string, pos: 'before' | 'after'): void
  moveToEdge(pageId: string, edge: 'start' | 'end'): void
  select(pageId: string, opts: { ctrl?: boolean; shift?: boolean; toggle?: boolean }): void
  selectAll(): void
  clearSelection(): void
  undo(): void
  redo(): void
}

const HISTORY_LIMIT = 50

function snapshot(state: DocState): DocSnapshot {
  return { sources: state.sources, pages: state.pages }
}

function pushHistory(state: DocState): DocSnapshot[] {
  return [...state.past, snapshot(state)].slice(-HISTORY_LIMIT)
}

function collectActiveSourceIds(st: DocState): Set<string> {
  const activeIds = new Set<string>()
  for (const p of st.pages) activeIds.add(p.sourceId)
  for (const snap of [...st.past, ...st.future]) {
    for (const p of snap.pages) activeIds.add(p.sourceId)
  }
  return activeIds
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

  importPaths: (paths) => {
    if (paths.length === 0) return Promise.resolve()
    return enqueueDocTask(async () => {
      set({ importing: { label: '正在读取文件…', current: 0, total: paths.length } })
      const items: ImportItem[] = []
      try {
        for (let i = 0; i < paths.length; i++) {
          const p = paths[i]
          set({ importing: { label: `正在读取 ${p.split(/[\\/]/).pop() ?? p}`, current: i, total: paths.length } })
          try {
            const res = await window.api.readFile(p)
            items.push({ name: res.name, path: res.path, data: res.data, size: res.size })
          } catch (err) {
            useUiStore.getState().toast('error', `读取失败：${p}（${(err as Error).message}）`)
          }
        }
        if (items.length === 0) {
          set({ importing: null })
          return
        }
        await executeBatchImport(set, get, items, HISTORY_LIMIT)
      } finally {
        if (get().importing) set({ importing: null })
      }
    })
  },

  importDroppedFiles: (files) => {
    if (files.length === 0) return Promise.resolve()
    return enqueueDocTask(async () => {
      set({ importing: { label: '正在读取拖入文件…', current: 0, total: files.length } })
      const items: ImportItem[] = []
      try {
        for (let i = 0; i < files.length; i++) {
          const f = files[i]
          set({ importing: { label: `正在读取 ${f.name}`, current: i, total: files.length } })
          try {
            const data = new Uint8Array(await f.arrayBuffer())
            items.push({ name: f.name, path: window.api.pathForFile(f) || undefined, data, size: f.size })
          } catch (err) {
            useUiStore.getState().toast('error', `读取失败：${f.name}（${(err as Error).message}）`)
          }
        }
        if (items.length === 0) {
          set({ importing: null })
          return
        }
        await executeBatchImport(set, get, items, HISTORY_LIMIT)
      } finally {
        if (get().importing) set({ importing: null })
      }
    })
  },

  importScannedPages: (sourceName, items) => {
    if (items.length === 0) return
    const state = get()
    const wasEmpty = state.pages.length === 0
    const sourceId = nextId('src')
    const newPages: PageItem[] = items.map((it, idx) => ({
      id: nextId('pg'),
      sourceId,
      sourcePage: idx + 1,
      kind: 'image',
      rotation: it.rotation,
      url: it.url,
      wpx: it.wpx,
      hpx: it.hpx,
      wmm: it.wmm,
      hmm: it.hmm
    }))
    const totalSize = items.reduce((sum, it) => sum + it.size, 0)
    const source: SourceFile = {
      id: sourceId,
      name: sourceName,
      kind: 'image',
      size: totalSize,
      pageIds: newPages.map((p) => p.id)
    }
    set({
      past: pushHistory(state),
      future: [],
      sources: [...state.sources, source],
      pages: [...state.pages, ...newPages],
      selectedIds: newPages.map((p) => p.id),
      lastSelectedId: newPages[newPages.length - 1]?.id ?? null
    })
    const ui = useUiStore.getState()
    ui.toast('success', `已导入扫描文档（共 ${newPages.length} 页）`)
    if (wasEmpty && ui.appPrefs.autoWizard) ui.openPrintPreview(true)
  },

  clearAll: () => {
    const state = get()
    if (state.pages.length === 0) return
    set({
      past: pushHistory(state),
      future: [],
      sources: [],
      pages: [],
      selectedIds: [],
      swapMode: false,
      swapFirstId: null,
      lastSelectedId: null
    })
    useUiStore.getState().toast('info', '已清空全部页面')
  },

  removeSource: (sourceId) => {
    const state = get()
    const source = state.sources.find((x) => x.id === sourceId)
    if (!source) return
    const remainingPages = state.pages.filter((p) => p.sourceId !== sourceId)
    const removedFirst = Boolean(state.swapFirstId && source.pageIds.includes(state.swapFirstId))
    const canSwap = remainingPages.length >= 2
    set({
      past: pushHistory(state),
      future: [],
      sources: state.sources.filter((x) => x.id !== sourceId),
      pages: remainingPages,
      selectedIds: state.selectedIds.filter((id) => !source.pageIds.includes(id)),
      swapMode: canSwap ? state.swapMode : false,
      swapFirstId: canSwap && !removedFirst ? state.swapFirstId : null
    })
  },

  removePages: (ids) => {
    const state = get()
    if (ids.length === 0) return
    const idSet = new Set(ids)
    const sources = state.sources
      .map((src) => ({ ...src, pageIds: src.pageIds.filter((id) => !idSet.has(id)) }))
      .filter((src) => src.pageIds.length > 0)
    const remainingPages = state.pages.filter((p) => !idSet.has(p.id))
    const canSwap = remainingPages.length >= 2
    set({
      past: pushHistory(state),
      future: [],
      sources,
      pages: remainingPages,
      selectedIds: state.selectedIds.filter((id) => !idSet.has(id)),
      swapMode: canSwap ? state.swapMode : false,
      swapFirstId: canSwap && state.swapFirstId && !idSet.has(state.swapFirstId) ? state.swapFirstId : null
    })
  },

  rotate: (ids, dir) => {
    const state = get()
    if (ids.length === 0) return
    const idSet = new Set(ids)
    const nextPages: PageItem[] = []
    for (const p of state.pages) {
      if (idSet.has(p.id)) {
        nextPages.push({
          ...p,
          rotation: ((((p.rotation + dir * 90) % 360) + 360) % 360) as PageItem['rotation']
        })
      } else {
        nextPages.push(p)
      }
    }
    set({
      past: pushHistory(state),
      future: [],
      pages: nextPages
    })
  },

  startSwapMode: () => {
    if (get().pages.length < 2) {
      useUiStore.getState().toast('info', '至少需要 2 页才能使用两页互换')
      return
    }
    set({ swapMode: true, swapFirstId: null, selectedIds: [] })
  },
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
      set({ swapFirstId: null, selectedIds: [] })
      return
    }
    const pages = [...state.pages]
    const a = pages.findIndex((p) => p.id === state.swapFirstId)
    const b = pages.findIndex((p) => p.id === pageId)
    if (b === -1) return
    if (a === -1) {
      // 首选页若已失效，自动将本次点击页作为新的首个待互换页
      set({ swapFirstId: pageId, selectedIds: [pageId], lastSelectedId: pageId })
      return
    }
    ;[pages[a], pages[b]] = [pages[b], pages[a]]
    set({
      past: pushHistory(state),
      future: [],
      pages,
      swapFirstId: null,
      selectedIds: []
    })
    useUiStore.getState().toast('success', '两页位置已互换（可继续点选下一组，按 Esc 退出）')
  },

  replacePage: (pageId, file) =>
    enqueueDocTask(async () => {
      if (!get().pages.some((p) => p.id === pageId)) return
      set({ importing: { label: `正在载入替换页 ${file.name}`, current: 0, total: 1 } })
      let pinnedSourceId: string | null = null
      try {
        const data = new Uint8Array(await file.arrayBuffer())
        const { kind, pages: newPages } = await loadDocument(file.name, data, {
          officeConvert: useUiStore.getState().appPrefs.useOfficeConvert
        })
        if (newPages.length === 0) throw new Error('未解析到可替换的页面')
        const replacement = newPages[0]
        if (kind === 'pdf') pinnedSourceId = replacement.sourceId
        for (let i = 1; i < newPages.length; i++) {
          URL.revokeObjectURL(newPages[i].url)
        }

        let replaced = false
        set((cur) => {
          const index = cur.pages.findIndex((p) => p.id === pageId)
          if (index === -1) return { importing: null }
          replaced = true
          const targetPage = cur.pages[index]
          const source: SourceFile = {
            id: replacement.sourceId,
            name: file.name,
            kind,
            size: file.size,
            pageIds: [targetPage.id]
          }
          const updatedSources = cur.sources
            .map((src) => ({ ...src, pageIds: src.pageIds.filter((id) => id !== targetPage.id) }))
            .filter((src) => src.pageIds.length > 0)
          const pages = [...cur.pages]
          pages[index] = { ...targetPage, ...replacement, id: targetPage.id }
          return {
            past: pushHistory(cur),
            future: [],
            pages,
            sources: [...updatedSources, source],
            importing: null
          }
        })

        if (!replaced) {
          URL.revokeObjectURL(replacement.url)
          if (pinnedSourceId) {
            unpinPdfSource(pinnedSourceId)
            pinnedSourceId = null
          }
          prunePdfSources(collectActiveSourceIds(get()))
          return
        }
        useUiStore.getState().toast('success', `已用「${file.name}」替换该页`)
      } catch (err) {
        useUiStore.getState().toast('error', `替换失败：${(err as Error).message}`)
      } finally {
        if (pinnedSourceId) unpinPdfSource(pinnedSourceId)
        if (get().importing) set({ importing: null })
      }
    }),

  insertAfter: (anchorId, files) => {
    if (files.length === 0) return Promise.resolve()
    return enqueueDocTask(async () => {
      set({ importing: { label: '准备插入页面…', current: 0, total: files.length } })
      const newSources: SourceFile[] = []
      const newPages: PageItem[] = []
      const pinnedIds: string[] = []
      try {
        const officeConvert = useUiStore.getState().appPrefs.useOfficeConvert
        for (let i = 0; i < files.length; i++) {
          const f = files[i]
          set({ importing: { label: `正在载入 ${f.name}`, current: i, total: files.length } })
          const data = new Uint8Array(await f.arrayBuffer())
          const { kind, pages } = await loadDocument(f.name, data, { officeConvert })
          if (pages.length === 0) continue
          if (kind === 'pdf') pinnedIds.push(pages[0].sourceId)
          newSources.push({
            id: pages[0].sourceId,
            name: f.name,
            kind,
            size: f.size,
            pageIds: pages.map((p) => p.id)
          })
          newPages.push(...pages)
        }
        if (newPages.length === 0) {
          set({ importing: null })
          return
        }
        set((cur) => {
          const anchorIndex = anchorId ? cur.pages.findIndex((p) => p.id === anchorId) : cur.pages.length - 1
          const insertPos = anchorIndex === -1 ? cur.pages.length : anchorIndex + 1
          const pages = [...cur.pages]
          pages.splice(insertPos, 0, ...newPages)
          return {
            past: pushHistory(cur),
            future: [],
            pages,
            sources: [...cur.sources, ...newSources],
            selectedIds: newPages.map((p) => p.id),
            importing: null
          }
        })
        useUiStore.getState().toast('success', `已插入 ${newPages.length} 页`)
      } catch (err) {
        for (const p of newPages) URL.revokeObjectURL(p.url)
        for (const sid of pinnedIds) unpinPdfSource(sid)
        pinnedIds.length = 0
        prunePdfSources(collectActiveSourceIds(get()))
        useUiStore.getState().toast('error', `插入失败：${(err as Error).message}`)
      } finally {
        for (const sid of pinnedIds) unpinPdfSource(sid)
        if (get().importing) set({ importing: null })
      }
    })
  },

  movePage: (pageId, dir) => {
    const state = get()
    const index = state.pages.findIndex((p) => p.id === pageId)
    const target = index + dir
    if (index === -1 || target < 0 || target >= state.pages.length) return
    const pages = [...state.pages]
    ;[pages[index], pages[target]] = [pages[target], pages[index]]
    set({ past: pushHistory(state), future: [], pages })
  },

  reorder: (dragIds, targetId, pos) => {
    const state = get()
    const ids = Array.isArray(dragIds) ? dragIds : [dragIds]
    const next = computeReorderedPages(state.pages, ids, targetId, pos)
    if (!next || next.every((p, i) => p.id === state.pages[i].id)) {
      if (state.dropTarget) set({ dropTarget: null })
      return
    }
    set({
      past: pushHistory(state),
      future: [],
      pages: next,
      dropTarget: null,
      selectedIds: ids.length > 1 ? ids : state.selectedIds
    })
  },

  moveToEdge: (pageId, edge) => {
    const state = get()
    const index = state.pages.findIndex((p) => p.id === pageId)
    if (index === -1) return
    if ((edge === 'start' && index === 0) || (edge === 'end' && index === state.pages.length - 1)) return
    const pages = [...state.pages]
    const [moved] = pages.splice(index, 1)
    if (edge === 'start') pages.unshift(moved)
    else pages.push(moved)
    set({ past: pushHistory(state), future: [], pages })
  },

  select: (pageId, opts) => {
    const state = get()
    if (opts.shift && state.lastSelectedId) {
      const a = state.pages.findIndex((p) => p.id === state.lastSelectedId)
      const b = state.pages.findIndex((p) => p.id === pageId)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        set({ selectedIds: state.pages.slice(lo, hi + 1).map((p) => p.id) })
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
    if (opts.toggle && state.selectedIds.length === 1 && state.selectedIds[0] === pageId) {
      set({ selectedIds: [], lastSelectedId: null })
      return
    }
    set({ selectedIds: [pageId], lastSelectedId: pageId })
  },

  selectAll: () => set({ selectedIds: get().pages.map((p) => p.id) }),
  clearSelection: () => set({ selectedIds: [] }),

  undo: () => {
    const state = get()
    const prev = state.past[state.past.length - 1]
    if (!prev) return
    const kept = new Set(state.selectedIds)
    const canSwap = prev.pages.length >= 2
    set({
      past: state.past.slice(0, -1),
      future: [...state.future, snapshot(state)].slice(-HISTORY_LIMIT),
      sources: prev.sources,
      pages: prev.pages,
      selectedIds: prev.pages.filter((p) => kept.has(p.id)).map((p) => p.id),
      swapMode: canSwap ? state.swapMode : false,
      swapFirstId: null
    })
  },

  redo: () => {
    const state = get()
    const next = state.future[state.future.length - 1]
    if (!next) return
    const kept = new Set(state.selectedIds)
    const canSwap = next.pages.length >= 2
    set({
      future: state.future.slice(0, -1),
      past: pushHistory(state),
      sources: next.sources,
      pages: next.pages,
      selectedIds: next.pages.filter((p) => kept.has(p.id)).map((p) => p.id),
      swapMode: canSwap ? state.swapMode : false,
      swapFirstId: null
    })
  }
}))

useDocStore.subscribe(createAssetGc())
