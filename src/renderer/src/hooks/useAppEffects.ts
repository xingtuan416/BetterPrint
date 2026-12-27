import { useEffect } from 'react'
import { useDocStore } from '../stores/docStore'
import { serializeSettings, useUiStore } from '../stores/uiStore'

function isEditableTextElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase()
    return type !== 'range' && type !== 'checkbox' && type !== 'radio' && type !== 'button'
  }
  return false
}

/** 聚合应用级副作用：设置持久化、主题同步、系统打开文件监听、macOS 菜单动作路由、防误拖导航与快捷键 */
export function useAppEffects(): void {
  const theme = useUiStore((s) => s.theme)

  useEffect(() => {
    let disposed = false
    let saveTimer: number | undefined
    let dirty = false

    const flushSave = (): void => {
      if (!dirty) return
      dirty = false
      window.clearTimeout(saveTimer)
      saveTimer = undefined
      const st = useUiStore.getState()
      if (st.hydrated) void window.api.saveSettings(serializeSettings(st))
    }

    const unsub = useUiStore.subscribe((state, prev) => {
      // 跳过初始水合本身的迁移，避免每次启动 400ms 后冗余落盘
      if (!prev.hydrated || !state.hydrated) return
      if (
        state.theme !== prev.theme ||
        state.printSettings !== prev.printSettings ||
        state.appPrefs !== prev.appPrefs ||
        state.recents !== prev.recents
      ) {
        dirty = true
        window.clearTimeout(saveTimer)
        saveTimer = window.setTimeout(flushSave, 400)
      }
    })

    const offOpen = window.api.onOpenFiles((paths) => {
      if (paths.length > 0) void useDocStore.getState().importPaths(paths)
    })

    const offMenu = window.api.onMenuAction((action) => {
      if (isEditableTextElement(document.activeElement)) {
        document.execCommand(action)
        return
      }
      const doc = useDocStore.getState()
      const ui = useUiStore.getState()
      if (doc.importing || ui.printPreviewOpen || ui.previewPageId || ui.scanModalOpen || ui.modeGuideOpen) return
      if (action === 'undo') doc.undo()
      else if (action === 'redo') doc.redo()
      else if (action === 'selectAll') doc.selectAll()
    })

    // 即使磁盘设置读取异常，也必须完成默认水合并拉取启动队列，避免保存与文件打开永久失灵
    void window.api
      .loadSettings()
      .catch(() => null)
      .then((data) => {
        if (disposed) return []
        useUiStore.getState().hydrate(data)
        return window.api.takeOpenFiles().catch(() => [])
      })
      .then((paths) => {
        if (!disposed && paths.length > 0) {
          void useDocStore.getState().importPaths(paths)
        }
      })

    window.addEventListener('beforeunload', flushSave)
    return () => {
      disposed = true
      window.removeEventListener('beforeunload', flushSave)
      flushSave()
      unsub()
      offOpen()
      offMenu()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // 全局拦截未消费的文件拖放，防止拖到标题栏/工具栏/侧栏时触发导航劫持
  useEffect(() => {
    const preventFileNav = (e: DragEvent): void => {
      if (e.defaultPrevented) return
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        e.preventDefault()
      }
    }
    window.addEventListener('dragover', preventFileNav)
    window.addEventListener('drop', preventFileNav)
    return () => {
      window.removeEventListener('dragover', preventFileNav)
      window.removeEventListener('drop', preventFileNav)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const doc = useDocStore.getState()
      const ui = useUiStore.getState()

      // Escape 按严格层级顺序响应，且允许在 range 滑块获焦时生效
      if (e.key === 'Escape') {
        if (ui.scanModalOpen || ui.modeGuideOpen) return
        if (ui.previewPageId) ui.setPreviewPage(null)
        else if (ui.printPreviewOpen) {
          if (!ui.printBusy) ui.closePrintPreview()
        } else if (doc.swapMode) {
          doc.exitSwapMode()
        }
        return
      }

      if (isEditableTextElement(e.target as Element | null)) return
      if (doc.importing || ui.printPreviewOpen || ui.previewPageId || ui.scanModalOpen || ui.modeGuideOpen) return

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
}
