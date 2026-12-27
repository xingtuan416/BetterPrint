import { getFileExt, IMAGE_EXTS, OFFICE_CONVERT_EXTS } from '../../../../shared/formats'
import type { PageItem, PageKind } from '../../types'
import { loadImagePages } from './image'

export interface LoadResult {
  kind: PageKind
  pages: PageItem[]
}

export interface LoadOptions {
  /** .docx 是否改用本机办公组件转换为 PDF（更精确，较慢） */
  officeConvert?: boolean
}

const NEEDS_CONVERT = new Set<string>(OFFICE_CONVERT_EXTS)
const IMAGE_SET = new Set<string>(IMAGE_EXTS)

async function convertAndLoadPdf(name: string, data: Uint8Array): Promise<LoadResult> {
  const pdf = await window.api.convertToPdfBuffer(name, data)
  if (!pdf || pdf.length === 0) throw new Error('转换结果为空，请重试')
  const { loadPdfPages } = await import('./pdf')
  return { kind: 'pdf', pages: await loadPdfPages(pdf) }
}

/** 根据扩展名按需动态分发加载器，避免首屏加载 pdfjs-dist 与 docx-preview 重分包 */
export async function loadDocument(name: string, data: Uint8Array, opts: LoadOptions = {}): Promise<LoadResult> {
  const ext = getFileExt(name)

  if (NEEDS_CONVERT.has(ext) || (ext === 'docx' && opts.officeConvert)) {
    return convertAndLoadPdf(name, data)
  }

  if (ext === 'pdf') {
    const { loadPdfPages } = await import('./pdf')
    return { kind: 'pdf', pages: await loadPdfPages(data) }
  }
  if (ext === 'docx') {
    const { loadDocxPages } = await import('./docx')
    return { kind: 'docx', pages: await loadDocxPages(data) }
  }
  if (IMAGE_SET.has(ext)) return { kind: 'image', pages: await loadImagePages(data, name) }
  throw new Error(`不支持的文件格式：.${ext || '(未知)'}`)
}
