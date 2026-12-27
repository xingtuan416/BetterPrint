/** 需经本机 Office/WPS/LibreOffice 转 PDF 的文档扩展名 */
export const OFFICE_CONVERT_EXTS = ['doc', 'xls', 'xlsx', 'ppt', 'pptx'] as const
export const WORD_EXTS = ['docx', 'doc'] as const
export const EXCEL_EXTS = ['xls', 'xlsx'] as const
export const PPT_EXTS = ['ppt', 'pptx'] as const
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'] as const

/** 全应用统一支持的文档扩展名（不含点号） */
export const SUPPORTED_EXTS = [
  'pdf',
  'docx',
  'doc',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'png',
  'jpg',
  'jpeg',
  'webp'
] as const

/** 允许打开与读取的扩展名集合（含点号，小写） */
export const OPEN_EXTS_SET: ReadonlySet<string> = new Set(SUPPORTED_EXTS.map((ext) => `.${ext}`))

/** `<input type="file" accept=...>` 属性值 */
export const FILE_ACCEPT_ATTR = SUPPORTED_EXTS.map((ext) => `.${ext}`).join(',')

/** 拖拽文件过滤正则 */
export const SUPPORTED_EXT_REGEX = /\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|webp)$/i

/** 提取小写文件扩展名（不含点号；无扩展名或点文件如 `.pdf` 返回空字符串，与 path.extname 语义一致） */
export function getFileExt(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  const slashIdx = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  const base = slashIdx >= 0 ? trimmed.slice(slashIdx + 1) : trimmed
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}
