import type { PageItem, PageKind } from '../../types'
import { loadImagePages } from './image'
import { loadDocxPages } from './docx'
import { loadPdfPages } from './pdf'

export interface LoadResult {
  kind: PageKind
  pages: PageItem[]
}

export interface LoadOptions {
  /** .docx 是否改用本机 Office/WPS 转换为 PDF（更精确，较慢） */
  officeConvert?: boolean
}

/** 需要本机转换组件的格式（无法纯前端渲染） */
const NEEDS_CONVERT = new Set(['doc', 'xls', 'xlsx', 'ppt', 'pptx'])

async function convertAndLoadPdf(name: string, data: Uint8Array): Promise<LoadResult> {
  const { data: pdf } = await window.api.convertToPdfBuffer(name, data)
  return { kind: 'pdf', pages: await loadPdfPages(pdf) }
}

/**
 * 根据扩展名分发到对应加载器。
 * doc / xls / xlsx / ppt / pptx 必须走本机转换（Word / WPS / LibreOffice）；
 * docx 默认走内置渲染，可由 officeConvert 开关切换为精确转换。
 */
export async function loadDocument(name: string, data: Uint8Array, opts: LoadOptions = {}): Promise<LoadResult> {
  const ext = (name.toLowerCase().split('.').pop() ?? '').trim()

  if (NEEDS_CONVERT.has(ext)) {
    return convertAndLoadPdf(name, data)
  }
  if (ext === 'docx' && opts.officeConvert) {
    return convertAndLoadPdf(name, data)
  }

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
      throw new Error('本机缺少可转换 .doc 的 Word / WPS / LibreOffice，请安装任意一款，或将文件另存为 .docx')
    default:
      throw new Error(`不支持的文件格式：.${ext || '(未知)'}`)
  }
}

export function fileIconKind(name: string): PageKind {
  const ext = (name.toLowerCase().split('.').pop() ?? '').trim()
  if (ext === 'pdf') return 'pdf'
  if (['docx', 'doc', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return 'docx'
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image'
  return 'docx'
}
