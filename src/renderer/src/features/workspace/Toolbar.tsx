import { useMemo, useRef } from 'react'
import { FILE_ACCEPT_ATTR } from '../../../../shared/formats'
import { Icon } from '../../components/Icons'
import { describeRangeIssue, resolveRangePages } from '../../engine/layout'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'

export function Toolbar() {
  const pages = useDocStore((s) => s.pages)
  const selectedIds = useDocStore((s) => s.selectedIds)
  const swapMode = useDocStore((s) => s.swapMode)
  const past = useDocStore((s) => s.past)
  const future = useDocStore((s) => s.future)
  const importPaths = useDocStore((s) => s.importPaths)
  const rotate = useDocStore((s) => s.rotate)
  const removePages = useDocStore((s) => s.removePages)
  const startSwapMode = useDocStore((s) => s.startSwapMode)
  const exitSwapMode = useDocStore((s) => s.exitSwapMode)
  const replacePage = useDocStore((s) => s.replacePage)
  const insertAfter = useDocStore((s) => s.insertAfter)
  const undo = useDocStore((s) => s.undo)
  const redo = useDocStore((s) => s.redo)
  const settings = useUiStore((s) => s.printSettings)
  const openPrintPreview = useUiStore((s) => s.openPrintPreview)
  const openScanModal = useUiStore((s) => s.openScanModal)

  const replaceInput = useRef<HTMLInputElement>(null)
  const insertInput = useRef<HTMLInputElement>(null)

  const hasPages = pages.length > 0
  const hasSelection = selectedIds.length > 0
  const canPreview = useMemo(() => {
    if (!hasPages) return false
    if (settings.rangeMode === 'custom' && describeRangeIssue(settings.rangeText, pages.length)) {
      return false
    }
    return resolveRangePages(pages, settings, selectedIds).length > 0
  }, [hasPages, pages, settings, selectedIds])

  const onImport = async (): Promise<void> => {
    const paths = await window.api.openFiles()
    if (paths.length > 0) void importPaths(paths)
  }

  return (
    <div className="toolbar">
      <button
        type="button"
        className="tbtn ghost"
        onClick={() => void onImport()}
        title="添加 PDF、Office 文档或图片到当前打印队列（不修改原文件）"
      >
        <Icon name="plus" size={15} />
        导入文档
      </button>

      <button
        type="button"
        className="tbtn ghost"
        onClick={openScanModal}
        title="调用本机扫描仪 / 一体机连续扫描纸质文档，并支持白底黑字画质增强"
      >
        <Icon name="scan" size={15} />
        扫描文档
      </button>

      <div className="tb-group" role="group" aria-label="历史操作">
        <button type="button" className="tbtn icon-only" onClick={undo} disabled={past.length === 0} title="撤销上一步操作（Ctrl+Z）">
          <Icon name="undo" size={15} />
        </button>
        <button type="button" className="tbtn icon-only" onClick={redo} disabled={future.length === 0} title="恢复已撤销的操作（Ctrl+Y）">
          <Icon name="redo" size={15} />
        </button>
      </div>

      <div className="tb-group" role="group" aria-label="页面编辑">
        <button
          type="button"
          className="tbtn icon-only"
          onClick={() => rotate(selectedIds, -1)}
          disabled={!hasSelection}
          title="将选中页面向左（逆时针）旋转 90°"
        >
          <Icon name="rotateCcw" size={15} />
        </button>
        <button
          type="button"
          className="tbtn icon-only"
          onClick={() => rotate(selectedIds, 1)}
          disabled={!hasSelection}
          title="将选中页面向右（顺时针）旋转 90°"
        >
          <Icon name="rotateCw" size={15} />
        </button>
        <span className="sep" />
        <button
          type="button"
          className={`tbtn ${swapMode ? 'active' : ''}`}
          onClick={() => (swapMode ? exitSwapMode() : startSwapMode())}
          disabled={!swapMode && pages.length < 2}
          title={swapMode ? '退出两页互换模式（Esc）' : '开启后依次点击任意两张页面，即可直接互换它们的位置'}
        >
          <Icon name="swap" size={14} />
          {swapMode ? '退出互换' : '两页互换'}
        </button>
        <button
          type="button"
          className="tbtn"
          onClick={() => replaceInput.current?.click()}
          disabled={selectedIds.length !== 1}
          title={selectedIds.length === 1 ? '选择另一张图片或文档第 1 页，替换当前选中的这一页' : '请先单独选中 1 页后再替换'}
        >
          <Icon name="replace" size={14} />
          替换此页
        </button>
        <button
          type="button"
          className="tbtn"
          onClick={() => insertInput.current?.click()}
          disabled={!hasPages}
          title={hasSelection ? '导入新文件并插入到当前选中页的后面' : '导入新文件并追加到文档末尾'}
        >
          <Icon name="insert" size={14} />
          插入页面
        </button>
        <span className="sep" />
        <button
          type="button"
          className="tbtn danger"
          onClick={() => removePages(selectedIds)}
          disabled={!hasSelection}
          title="从本次打印队列中移除选中的页面（不会删除原文件，可按 Ctrl+Z 撤销）"
        >
          <Icon name="trash" size={14} />
          移除页面
        </button>
      </div>

      <div className="spacer" />

      <button
        type="button"
        className="tbtn primary"
        onClick={() => openPrintPreview(false)}
        disabled={!canPreview}
        title={canPreview ? '查看按当前打印模式排好版后的每一面纸张效果' : '请先导入文档并确保当前打印页范围包含至少 1 页'}
      >
        <Icon name="eye" size={15} />
        排版预览
      </button>

      <input
        ref={replaceInput}
        type="file"
        accept={FILE_ACCEPT_ATTR}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file && selectedIds.length === 1) void replacePage(selectedIds[0], file)
        }}
      />
      <input
        ref={insertInput}
        type="file"
        accept={FILE_ACCEPT_ATTR}
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length > 0) void insertAfter(selectedIds[selectedIds.length - 1] ?? null, files)
        }}
      />
    </div>
  )
}
