import { useRef } from 'react'
import { Icon } from './Icons'
import { useDocStore } from '../stores/docStore'
import { useUiStore } from '../stores/uiStore'

const ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp'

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
  const openPrintPreview = useUiStore((s) => s.openPrintPreview)

  const replaceInput = useRef<HTMLInputElement>(null)
  const insertInput = useRef<HTMLInputElement>(null)

  const hasPages = pages.length > 0
  const hasSelection = selectedIds.length > 0

  const onReplace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file && selectedIds.length === 1) void replacePage(selectedIds[0], file)
  }
  const onInsert = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length > 0) void insertAfter(selectedIds[selectedIds.length - 1] ?? null, files)
  }

  const onImport = async (): Promise<void> => {
    const paths = await window.api.openFiles()
    if (paths.length > 0) void importPaths(paths)
  }

  return (
    <div className="toolbar">
      <button className="tbtn ghost" onClick={() => void onImport()} title="导入 PDF / Word / 图片（可多选）">
        <Icon name="folder" size={16} />
        导入
      </button>

      <div className="sep" />

      <button className="tbtn icon-only" onClick={undo} disabled={past.length === 0} title="撤销（Ctrl+Z）">
        <Icon name="undo" size={16} />
      </button>
      <button className="tbtn icon-only" onClick={redo} disabled={future.length === 0} title="重做（Ctrl+Y）">
        <Icon name="redo" size={16} />
      </button>

      <div className="sep" />

      <button
        className="tbtn icon-only"
        onClick={() => rotate(selectedIds, -1)}
        disabled={!hasSelection}
        title="逆时针旋转 90°"
      >
        <Icon name="rotateCcw" size={16} />
      </button>
      <button
        className="tbtn icon-only"
        onClick={() => rotate(selectedIds, 1)}
        disabled={!hasSelection}
        title="顺时针旋转 90°"
      >
        <Icon name="rotateCw" size={16} />
      </button>
      <button
        className="tbtn"
        onClick={() => removePages(selectedIds)}
        disabled={!hasSelection}
        title="删除选中页面（Delete）"
      >
        <Icon name="trash" size={15} />
        删除
      </button>
      <button
        className={`tbtn ${swapMode ? 'active' : ''}`}
        onClick={() => (swapMode ? exitSwapMode() : startSwapMode())}
        disabled={!hasPages}
        title={swapMode ? '退出交换模式（Esc）' : '交换模式：依次点选两页互换位置'}
      >
        <Icon name="swap" size={15} />
        {swapMode ? '交换中…' : '交换'}
      </button>
      <button
        className="tbtn"
        onClick={() => replaceInput.current?.click()}
        disabled={selectedIds.length !== 1}
        title={selectedIds.length === 1 ? '用图片或文档页替换选中页' : '选中 1 页后可替换'}
      >
        <Icon name="replace" size={15} />
        替换
      </button>
      <button
        className="tbtn"
        onClick={() => insertInput.current?.click()}
        disabled={!hasPages}
        title={hasSelection ? '将文件插入到选中页之后' : '将文件插入到末尾'}
      >
        <Icon name="insert" size={15} />
        插入
      </button>

      <div className="spacer" />

      <button className="tbtn primary" onClick={() => openPrintPreview(false)} disabled={!hasPages} title="预览打印版式">
        <Icon name="print" size={16} />
        打印预览
      </button>

      <input ref={replaceInput} type="file" accept={ACCEPT} style={{ display: 'none' }} onChange={onReplace} />
      <input ref={insertInput} type="file" accept={ACCEPT} multiple style={{ display: 'none' }} onChange={onInsert} />
    </div>
  )
}
