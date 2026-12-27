/** 解析本次拖拽应一起移动的页面 ID（保持当前文档顺序） */
export function resolveDragIds<T extends { id: string }>(
  pages: readonly T[],
  selectedIds: readonly string[],
  anchorId: string
): string[] {
  if (!pages.some((p) => p.id === anchorId)) return []
  const selectedSet = new Set(selectedIds)
  if (selectedSet.has(anchorId) && selectedSet.size > 1) {
    return pages.filter((p) => selectedSet.has(p.id)).map((p) => p.id)
  }
  return [anchorId]
}

/** 计算单张或多张页面拖拽到目标页前/后的新顺序；无效或目标在拖拽组内返回 null */
export function computeReorderedPages<T extends { id: string }>(
  pages: readonly T[],
  dragIds: readonly string[],
  targetId: string,
  pos: 'before' | 'after'
): T[] | null {
  if (dragIds.length === 0) return null
  const dragSet = new Set(dragIds)
  if (dragSet.has(targetId)) return null

  const moved: T[] = []
  const remaining: T[] = []
  for (const page of pages) {
    if (dragSet.has(page.id)) moved.push(page)
    else remaining.push(page)
  }
  if (moved.length === 0) return null

  const targetIdx = remaining.findIndex((p) => p.id === targetId)
  if (targetIdx === -1) return null

  const insertAt = pos === 'after' ? targetIdx + 1 : targetIdx
  const next = [...remaining]
  next.splice(insertAt, 0, ...moved)
  return next
}
