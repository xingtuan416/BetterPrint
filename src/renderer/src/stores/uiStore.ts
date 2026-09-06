import { create } from 'zustand'
import type { PrintMode, PrintSettings, Toast, ToastType } from '../types'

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
    size: 10
  },
  rangeMode: 'all',
  rangeText: ''
}

export interface RecentFile {
  name: string
  path: string
}

/** 应用偏好（独立于打印版式参数） */
export interface AppPrefs {
  /** 导入完成后自动打开双面向导（仅任务从空开始时） */
  autoWizard: boolean
  /** .docx 改用本机 Office/WPS 转换为 PDF（更精确，较慢） */
  useOfficeConvert: boolean
}

export const DEFAULT_APP_PREFS: AppPrefs = {
  autoWizard: true,
  useOfficeConvert: false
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
  /** 打开预览时是否自动进入双面向导 */
  wizardRequested: boolean
  /** 单页大图预览 */
  previewPageId: string | null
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
  setPreviewPage(id: string | null): void
  setViewZoom(z: number): void
  toast(type: ToastType, text: string): void
  dismissToast(id: number): void
}

let toastSeq = 1

export const useUiStore = create<UiState>((set, get) => ({
  theme: 'light',
  printSettings: DEFAULT_PRINT_SETTINGS,
  appPrefs: DEFAULT_APP_PREFS,
  recents: [],
  hydrated: false,
  printPreviewOpen: false,
  wizardRequested: false,
  previewPageId: null,
  viewZoom: 100,
  toasts: [],

  setTheme: (theme) => set({ theme }),
  toggleTheme: () => set({ theme: get().theme === 'dark' ? 'light' : 'dark' }),

  updatePrint: (partial) => set({ printSettings: { ...get().printSettings, ...partial } }),

  setMode: (mode) => set({ printSettings: { ...get().printSettings, mode } }),

  setPrintSettings: (printSettings) => set({ printSettings }),

  setAppPref: (partial) => set({ appPrefs: { ...get().appPrefs, ...partial } }),

  hydrate: (data) => {
    if (!data || typeof data !== 'object') {
      set({ hydrated: true })
      return
    }
    const d = data as {
      theme?: 'dark' | 'light'
      printSettings?: Partial<PrintSettings>
      appPrefs?: Partial<AppPrefs>
      recents?: RecentFile[]
    }
    set({
      theme: d.theme === 'dark' ? 'dark' : 'light',
      printSettings: {
        ...DEFAULT_PRINT_SETTINGS,
        ...d.printSettings,
        pageNumbers: { ...DEFAULT_PRINT_SETTINGS.pageNumbers, ...d.printSettings?.pageNumbers }
      },
      appPrefs: { ...DEFAULT_APP_PREFS, ...d.appPrefs },
      recents: Array.isArray(d.recents) ? d.recents.slice(0, 10) : [],
      hydrated: true
    })
  },

  addRecent: (path, name) => {
    if (!path) return
    const rest = get().recents.filter((r) => r.path !== path)
    set({ recents: [{ path, name }, ...rest].slice(0, 10) })
  },

  removeRecent: (path) => set({ recents: get().recents.filter((r) => r.path !== path) }),

  openPrintPreview: (withWizard = false) =>
    set({ printPreviewOpen: true, previewPageId: null, wizardRequested: withWizard }),
  closePrintPreview: () => set({ printPreviewOpen: false, wizardRequested: false }),

  setPreviewPage: (id) => set({ previewPageId: id }),

  setViewZoom: (z) => set({ viewZoom: Math.min(220, Math.max(40, Math.round(z))) }),

  toast: (type, text) => {
    const t: Toast = { id: toastSeq++, type, text }
    set({ toasts: [...get().toasts, t] })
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
