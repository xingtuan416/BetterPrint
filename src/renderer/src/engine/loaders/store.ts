/** 轻量零依赖源 PDF 仓库与 ID 生成器（与 pdfjs-dist 解耦，避免首屏误引入 pdfjs 分包） */

let uid = 0
export function nextId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(uid++).toString(36)}`
}

const pdfSourceStore = new Map<string, Uint8Array>()
const pinnedSources = new Map<string, number>()

export function getPdfSource(sourceId: string): Uint8Array | undefined {
  return pdfSourceStore.get(sourceId)
}

export function setPdfSource(sourceId: string, data: Uint8Array): void {
  pdfSourceStore.set(sourceId, data)
}

export function deletePdfSource(sourceId: string): void {
  pdfSourceStore.delete(sourceId)
}

/** 固定在途导入的 PDF 源字节，防止并发状态变更触发 assetGc 误回收 */
export function pinPdfSource(sourceId: string): void {
  pinnedSources.set(sourceId, (pinnedSources.get(sourceId) ?? 0) + 1)
}

export function unpinPdfSource(sourceId: string): void {
  const next = (pinnedSources.get(sourceId) ?? 0) - 1
  if (next <= 0) pinnedSources.delete(sourceId)
  else pinnedSources.set(sourceId, next)
}

/** 回收不再被当前页面、历史栈或在途导入引用的源 PDF 字节 */
export function prunePdfSources(activeSourceIds: Set<string>): void {
  for (const id of pdfSourceStore.keys()) {
    if (!activeSourceIds.has(id) && !pinnedSources.has(id)) {
      pdfSourceStore.delete(id)
    }
  }
}
