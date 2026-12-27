import type { PageItem } from '../types'
import { prunePdfSources } from '../engine/loaders/store'

interface AssetSnapshot {
  pages: PageItem[]
}

/**
 * 资源引用回收器：
 * 追踪当前页面与撤销/重做历史中仍在引用的 Blob URL 与源 PDF ID，
 * 自动释放不再被引用的位图与源 PDF 字节（已 pin 的在途导入源不会被误回收）。
 */
export function createAssetGc() {
  let knownBlobUrls: Set<string> | null = null
  let prevPages: PageItem[] | null = null
  let prevPast: AssetSnapshot[] | null = null
  let prevFuture: AssetSnapshot[] | null = null

  return (state: { pages: PageItem[]; past: AssetSnapshot[]; future: AssetSnapshot[] }): void => {
    if (state.pages === prevPages && state.past === prevPast && state.future === prevFuture) {
      return
    }
    prevPages = state.pages
    prevPast = state.past
    prevFuture = state.future

    const urls = new Set<string>()
    const sourceIds = new Set<string>()

    const collect = (list: PageItem[]): void => {
      for (const p of list) {
        urls.add(p.url)
        sourceIds.add(p.sourceId)
      }
    }

    collect(state.pages)
    for (const snap of state.past) collect(snap.pages)
    for (const snap of state.future) collect(snap.pages)

    if (knownBlobUrls) {
      for (const url of knownBlobUrls) {
        if (!urls.has(url)) URL.revokeObjectURL(url)
      }
    }
    knownBlobUrls = urls
    prunePdfSources(sourceIds)
  }
}
