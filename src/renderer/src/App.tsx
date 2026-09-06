import { useEffect } from 'react'
import { TitleBar } from './components/TitleBar'
import { Toolbar } from './components/Toolbar'
import { LeftPanel } from './components/LeftPanel'
import { PageGrid } from './components/PageGrid'
import { RightPanel } from './components/RightPanel'
import { StatusBar } from './components/StatusBar'
import { PrintPreview } from './components/PrintPreview'
import { PreviewModal } from './components/PreviewModal'
import { ImportOverlay, Toasts } from './components/Feedback'
import { useDocStore } from './stores/docStore'
import { serializeSettings, useUiStore } from './stores/uiStore'

export default function App() {
  const theme = useUiStore((s) => s.theme)

  // 设置加载与持久化
  useEffect(() => {
    let saveTimer: number | undefined
    const unsub = useUiStore.subscribe((state, prev) => {
      if (!state.hydrated) return
      if (
        state.theme !== prev.theme ||
        state.printSettings !== prev.printSettings ||
        state.appPrefs !== prev.appPrefs ||
        state.recents !== prev.recents
      ) {
        window.clearTimeout(saveTimer)
        saveTimer = window.setTimeout(() => {
          void window.api.saveSettings(serializeSettings(state))
        }, 400)
      }
    })
    void window.api.loadSettings().then((data) => useUiStore.getState().hydrate(data))
    return () => {
      unsub()
      window.clearTimeout(saveTimer)
    }
  }, [])

  // 主题应用
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // 系统以文件方式打开（双击 / 右键打开方式 / 命令行）→ 自动导入
  useEffect(() => {
    return window.api.onOpenFiles((paths) => {
      if (paths.length > 0) void useDocStore.getState().importPaths(paths)
    })
  }, [])

  // 全局快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return
      }
      const doc = useDocStore.getState()
      const ui = useUiStore.getState()

      if (e.key === 'Escape') {
        if (ui.previewPageId) ui.setPreviewPage(null)
        else if (doc.swapMode) doc.exitSwapMode()
        else if (ui.printPreviewOpen) ui.closePrintPreview()
        return
      }

      if (ui.printPreviewOpen || ui.previewPageId) return

      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) doc.redo()
        else doc.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        doc.redo()
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        doc.selectAll()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (doc.selectedIds.length > 0) doc.removePages(doc.selectedIds)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <div className="app-root">
        <TitleBar />
        <Toolbar />
        <div className="workbench">
          <LeftPanel />
          <PageGrid />
          <RightPanel />
        </div>
        <StatusBar />
      </div>
      <PrintPreview />
      <PreviewModal />
      <ImportOverlay />
      <Toasts />
    </>
  )
}
