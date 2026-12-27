import { create } from 'zustand'
import type {
  Orientation,
  PageNumPosition,
  PageNumStyle,
  PaperSize,
  PrintMode,
  PrintSettings,
  Toast,
  ToastType
} from '../types'

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  mode: 'standard',
  paper: 'A4',
  orientation: 'portrait',
  perSheet: 1,
  bookDirection: 'vertical',
  gutter: 0,
  examStyle: 'fold',
  margin: 8,
  zoomMode: 'fit',
  zoomPercent: 100,
  grayscale: false,
  copies: 1,
  duplexOutputFace: 'down',
  printerName: '',
  pageNumbers: {
    enabled: false,
    start: 1,
    style: 'plain',
    position: 'bottom-center',
    size: 10,
    scope: 'page'
  },
  rangeMode: 'all',
  rangeText: ''
}

interface RecentFile {
  name: string
  path: string
}

/** 应用偏好（独立于打印版式参数） */
interface AppPrefs {
  /** 导入完成后自动打开双面向导（仅任务从空开始时） */
  autoWizard: boolean
  /** .docx 改用本机 Office/WPS 转换为 PDF（更精确，较慢） */
  useOfficeConvert: boolean
}

const DEFAULT_APP_PREFS: AppPrefs = {
  autoWizard: true,
  useOfficeConvert: false
}

const VALID_MODES = new Set<PrintMode>(['standard', 'booklet', 'book', 'exam'])
const VALID_PAPERS = new Set<PaperSize>(['A4', 'A3', 'Letter'])
const VALID_ORIENTATIONS = new Set<Orientation>(['portrait', 'landscape'])
const VALID_PER_SHEET = new Set<1 | 2 | 4>([1, 2, 4])
const VALID_ZOOM_MODES = new Set<PrintSettings['zoomMode']>(['fit', 'actual', 'custom'])
const VALID_RANGE_MODES = new Set<PrintSettings['rangeMode']>(['all', 'selected', 'custom'])
const VALID_PN_STYLES = new Set<PageNumStyle>(['plain', 'fraction', 'dashed'])
const VALID_PN_POSITIONS = new Set<PageNumPosition>([
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
])

const MAX_TOASTS = 5

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.trunc(raw))) : fallback
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

/** 对磁盘加载的设置做全字段白名单清洗与范围裁剪，杜绝损坏配置引发死循环或白屏崩溃 */
export function sanitizePersistedSettings(data: unknown): {
  theme: 'dark' | 'light'
  printSettings: PrintSettings
  appPrefs: AppPrefs
  recents: RecentFile[]
} {
  if (!isRecord(data)) {
    return {
      theme: 'light',
      printSettings: DEFAULT_PRINT_SETTINGS,
      appPrefs: DEFAULT_APP_PREFS,
      recents: []
    }
  }

  const ps = isRecord(data.printSettings) ? data.printSettings : {}
  const pn = isRecord(ps.pageNumbers) ? ps.pageNumbers : {}
  const prefs = isRecord(data.appPrefs) ? data.appPrefs : {}

  const seenRecent = new Set<string>()
  const recents: RecentFile[] = []
  if (Array.isArray(data.recents)) {
    for (const item of data.recents) {
      if (!isRecord(item)) continue
      const p = typeof item.path === 'string' ? item.path.trim() : ''
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      if (!p || !name || seenRecent.has(p)) continue
      seenRecent.add(p)
      recents.push({ path: p, name })
      if (recents.length >= 10) break
    }
  }

  return {
    theme: data.theme === 'dark' ? 'dark' : 'light',
    printSettings: {
      mode: VALID_MODES.has(ps.mode as PrintMode) ? (ps.mode as PrintMode) : DEFAULT_PRINT_SETTINGS.mode,
      paper: VALID_PAPERS.has(ps.paper as PaperSize) ? (ps.paper as PaperSize) : DEFAULT_PRINT_SETTINGS.paper,
      orientation: VALID_ORIENTATIONS.has(ps.orientation as Orientation)
        ? (ps.orientation as Orientation)
        : DEFAULT_PRINT_SETTINGS.orientation,
      perSheet: VALID_PER_SHEET.has(ps.perSheet as 1 | 2 | 4)
        ? (ps.perSheet as 1 | 2 | 4)
        : DEFAULT_PRINT_SETTINGS.perSheet,
      bookDirection: ps.bookDirection === 'horizontal' ? 'horizontal' : 'vertical',
      gutter: clampInt(ps.gutter, DEFAULT_PRINT_SETTINGS.gutter, 0, 20),
      examStyle: ps.examStyle === 'compact' ? 'compact' : 'fold',
      margin: clampInt(ps.margin, DEFAULT_PRINT_SETTINGS.margin, 0, 25),
      zoomMode: VALID_ZOOM_MODES.has(ps.zoomMode as PrintSettings['zoomMode'])
        ? (ps.zoomMode as PrintSettings['zoomMode'])
        : DEFAULT_PRINT_SETTINGS.zoomMode,
      zoomPercent: clampInt(ps.zoomPercent, DEFAULT_PRINT_SETTINGS.zoomPercent, 50, 200),
      grayscale: typeof ps.grayscale === 'boolean' ? ps.grayscale : DEFAULT_PRINT_SETTINGS.grayscale,
      copies: clampInt(ps.copies, DEFAULT_PRINT_SETTINGS.copies, 1, 999),
      duplexOutputFace: ps.duplexOutputFace === 'up' ? 'up' : 'down',
      printerName: typeof ps.printerName === 'string' ? ps.printerName.slice(0, 256) : '',
      pageNumbers: {
        enabled: typeof pn.enabled === 'boolean' ? pn.enabled : DEFAULT_PRINT_SETTINGS.pageNumbers.enabled,
        start: clampInt(pn.start, DEFAULT_PRINT_SETTINGS.pageNumbers.start, 0, 9999),
        style: VALID_PN_STYLES.has(pn.style as PageNumStyle)
          ? (pn.style as PageNumStyle)
          : DEFAULT_PRINT_SETTINGS.pageNumbers.style,
        position: VALID_PN_POSITIONS.has(pn.position as PageNumPosition)
          ? (pn.position as PageNumPosition)
          : DEFAULT_PRINT_SETTINGS.pageNumbers.position,
        size: clampInt(pn.size, DEFAULT_PRINT_SETTINGS.pageNumbers.size, 8, 22),
        scope: pn.scope === 'sheet' ? 'sheet' : 'page'
      },
      rangeMode: VALID_RANGE_MODES.has(ps.rangeMode as PrintSettings['rangeMode'])
        ? (ps.rangeMode as PrintSettings['rangeMode'])
        : DEFAULT_PRINT_SETTINGS.rangeMode,
      rangeText: typeof ps.rangeText === 'string' ? ps.rangeText.slice(0, 500) : ''
    },
    appPrefs: {
      autoWizard: typeof prefs.autoWizard === 'boolean' ? prefs.autoWizard : DEFAULT_APP_PREFS.autoWizard,
      useOfficeConvert:
        typeof prefs.useOfficeConvert === 'boolean' ? prefs.useOfficeConvert : DEFAULT_APP_PREFS.useOfficeConvert
    },
    recents
  }
}

interface UiState {
  theme: 'dark' | 'light'
  printSettings: PrintSettings
  appPrefs: AppPrefs
  recents: RecentFile[]
  /** 设置是否已从磁盘加载完成 */
  hydrated: boolean
  /** 打印预览浮层 */
  printPreviewOpen: boolean
  /** 打印/导出任务执行中（供全局 Esc 仲裁保护） */
  printBusy: boolean
  /** 双面打印向导是否展开 */
  wizardOpen: boolean
  /** 单页大图预览 */
  previewPageId: string | null
  /** 硬件扫描与画质增强弹窗 */
  scanModalOpen: boolean
  /** 打印模式图解弹窗 */
  modeGuideOpen: boolean
  /** 页面网格视图缩放（%） */
  viewZoom: number
  toasts: Toast[]

  setTheme(theme: 'dark' | 'light'): void
  toggleTheme(): void
  updatePrint(partial: Partial<PrintSettings>): void
  setMode(mode: PrintMode): void
  setPrintSettings(settings: PrintSettings): void
  setAppPref(partial: Partial<AppPrefs>): void
  hydrate(data: unknown): void
  addRecent(path: string, name: string): void
  removeRecent(path: string): void
  openPrintPreview(withWizard?: boolean): void
  closePrintPreview(): void
  setWizardOpen(open: boolean): void
  setPrintBusy(busy: boolean): void
  setPreviewPage(id: string | null): void
  openScanModal(): void
  closeScanModal(): void
  setModeGuideOpen(open: boolean): void
  setViewZoom(z: number): void
  toast(type: ToastType, text: string): void
  dismissToast(id: number): void
}

let toastSeq = 1
// 记录水合完成前用户主动修改过的分区，避免磁盘延迟返回时静默覆盖用户刚刚做的改动
const dirtyPreHydrate = {
  theme: false,
  printSettings: false,
  appPrefs: false,
  recents: false
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: 'light',
  printSettings: DEFAULT_PRINT_SETTINGS,
  appPrefs: DEFAULT_APP_PREFS,
  recents: [],
  hydrated: false,
  printPreviewOpen: false,
  printBusy: false,
  wizardOpen: false,
  previewPageId: null,
  scanModalOpen: false,
  modeGuideOpen: false,
  viewZoom: 100,
  toasts: [],

  setTheme: (theme) => {
    if (!get().hydrated) dirtyPreHydrate.theme = true
    set({ theme })
  },
  toggleTheme: () => {
    if (!get().hydrated) dirtyPreHydrate.theme = true
    set({ theme: get().theme === 'dark' ? 'light' : 'dark' })
  },

  updatePrint: (partial) => {
    if (!get().hydrated) dirtyPreHydrate.printSettings = true
    set({ printSettings: { ...get().printSettings, ...partial } })
  },

  setMode: (mode) => {
    if (!get().hydrated) dirtyPreHydrate.printSettings = true
    set({ printSettings: { ...get().printSettings, mode } })
  },

  setPrintSettings: (printSettings) => {
    if (!get().hydrated) dirtyPreHydrate.printSettings = true
    set({ printSettings })
  },

  setAppPref: (partial) => {
    if (!get().hydrated) dirtyPreHydrate.appPrefs = true
    set({ appPrefs: { ...get().appPrefs, ...partial } })
  },

  hydrate: (data) => {
    const clean = sanitizePersistedSettings(data)
    const cur = get()
    set({
      theme: dirtyPreHydrate.theme ? cur.theme : clean.theme,
      printSettings: dirtyPreHydrate.printSettings ? cur.printSettings : clean.printSettings,
      appPrefs: dirtyPreHydrate.appPrefs ? cur.appPrefs : clean.appPrefs,
      recents: dirtyPreHydrate.recents ? cur.recents : clean.recents,
      hydrated: true
    })
  },

  addRecent: (path, name) => {
    if (!path) return
    if (!get().hydrated) dirtyPreHydrate.recents = true
    const rest = get().recents.filter((r) => r.path !== path)
    set({ recents: [{ path, name }, ...rest].slice(0, 10) })
  },

  removeRecent: (path) => {
    if (!get().hydrated) dirtyPreHydrate.recents = true
    set({ recents: get().recents.filter((r) => r.path !== path) })
  },

  openPrintPreview: (withWizard = false) =>
    set({
      printPreviewOpen: true,
      previewPageId: null,
      modeGuideOpen: false,
      wizardOpen: withWizard
    }),
  closePrintPreview: () => set({ printPreviewOpen: false, wizardOpen: false, printBusy: false }),
  setWizardOpen: (open) => set({ wizardOpen: open }),
  setPrintBusy: (busy) => set({ printBusy: busy }),

  setPreviewPage: (id) => set({ previewPageId: id }),
  openScanModal: () => set({ scanModalOpen: true, previewPageId: null, modeGuideOpen: false }),
  closeScanModal: () => set({ scanModalOpen: false }),
  setModeGuideOpen: (open) => set({ modeGuideOpen: open }),

  setViewZoom: (z) => set({ viewZoom: Math.min(220, Math.max(40, Math.round(z))) }),

  toast: (type, text) => {
    const t: Toast = { id: toastSeq++, type, text }
    set({ toasts: [...get().toasts, t].slice(-MAX_TOASTS) })
    window.setTimeout(() => {
      set({ toasts: get().toasts.filter((x) => x.id !== t.id) })
    }, type === 'error' ? 6000 : 3600)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) })
}))

/** 序列化持久化数据（供主进程写入磁盘） */
export function serializeSettings(state: UiState): unknown {
  return {
    theme: state.theme,
    printSettings: state.printSettings,
    appPrefs: state.appPrefs,
    recents: state.recents
  }
}
