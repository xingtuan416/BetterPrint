/** 页面来源类型 */
export type PageKind = 'pdf' | 'docx' | 'image'

/** 导入的来源文件 */
export interface SourceFile {
  id: string
  name: string
  path?: string
  kind: PageKind
  size: number
  /** 该文件贡献的页面 id 列表 */
  pageIds: string[]
}

/**
 * 统一页面模型：所有格式最终都归一化为一张高分辨率位图。
 * 编辑与打印只面向该模型，与来源格式解耦。
 */
export interface PageItem {
  id: string
  sourceId: string
  /** 来源文件中的原始页码（从 1 开始） */
  sourcePage: number
  kind: PageKind
  rotation: 0 | 90 | 180 | 270
  /** 位图 Blob URL（JPEG，长边约 2200px ≈ 200DPI） */
  url: string
  wpx: number
  hpx: number
  /** 逻辑物理尺寸 mm（未旋转） */
  wmm: number
  hmm: number
}

export type PrintMode = 'standard' | 'booklet' | 'book' | 'exam'

export type PaperSize = 'A4' | 'A3' | 'Letter'
export type Orientation = 'portrait' | 'landscape'

export type PageNumStyle = 'plain' | 'fraction' | 'dashed'
type PageNumScope = 'page' | 'sheet'

export type PageNumPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'

export interface PageNumberSettings {
  enabled: boolean
  start: number
  style: PageNumStyle
  position: PageNumPosition
  /** 字号 pt */
  size: number
  /** 页码归属：page = 按逻辑页单元格分别印制，sheet = 按整张纸面印制 */
  scope: PageNumScope
}

export interface PrintSettings {
  mode: PrintMode
  paper: PaperSize
  /** 仅 standard 模式可自由选择 */
  orientation: Orientation
  /** standard 模式每面页数 */
  perSheet: 1 | 2 | 4
  /** book 模式排布方向：vertical = 上下（纵向纸），horizontal = 左右（横向纸） */
  bookDirection: 'vertical' | 'horizontal'
  /** book 模式装订线留白 mm */
  gutter: number
  /** exam 模式版式 */
  examStyle: 'fold' | 'compact'
  /** 页边距 mm */
  margin: number
  zoomMode: 'fit' | 'actual' | 'custom'
  /** 自定义缩放百分比（相对适应缩放） */
  zoomPercent: number
  grayscale: boolean
  copies: number
  /** 手动双面向导：打印机出纸面朝向（决定反面打印顺序） */
  duplexOutputFace: 'down' | 'up'
  /** 手动双面向导：记住的打印机名称 */
  printerName: string
  pageNumbers: PageNumberSettings
  rangeMode: 'all' | 'selected' | 'custom'
  rangeText: string
}

/** 一个页面在纸张上的摆放（单位 mm） */
export interface Placement {
  page: PageItem | null
  rotation: 0 | 90 | 180 | 270
  /** 所属网格单元格区域（mm，用于裁剪缩放溢出与定位按逻辑页页码） */
  cellX: number
  cellY: number
  cellW: number
  cellH: number
  /** 视觉包围盒（已计入旋转） */
  x: number
  y: number
  w: number
  h: number
  /** 旋转前的渲染尺寸 */
  renderW: number
  renderH: number
}

/** 一张纸的一面 */
export interface Sheet {
  index: number
  wmm: number
  hmm: number
  placements: Placement[]
}

export type ToastType = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  type: ToastType
  text: string
}
