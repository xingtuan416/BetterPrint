import type { PageItem, PageKind } from '../../types'
import { loadImagePages } from './image'
import { loadDocxPages } from './docx'
import { loadPdfPages } from './pdf'

export interface LoadResult {
  kind: PageKind
  pages: PageItem[]
}

/** 根据扩展名分发到对应加载器 */
export async function loadDocument(name: string, data: Uint8Array): Promise<LoadResult> {
  const ext = (name.toLowerCase().split('.').pop() ?? '').trim()

  switch (ext) {
    case 'pdf':
      return { kind: 'pdf', pages: await loadPdfPages(data) }
    case 'docx':
      return { kind: 'docx', pages: await loadDocxPages(data) }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
      return { kind: 'image', pages: await loadImagePages(data, name) }
    case 'doc':
      throw new Error('暂不支持 .doc 老格式，请在 Word 中另存为 .docx 后重试')
    default:
      throw new Error(`不支持的文件格式：.${ext || '(未知)'}`)
  }
}

export function fileIconKind(name: string): PageKind | 'unknown' {
  const ext = (name.toLowerCase().split('.').pop() ?? '').trim()
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'docx'
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image'
  return 'unknown'
}
