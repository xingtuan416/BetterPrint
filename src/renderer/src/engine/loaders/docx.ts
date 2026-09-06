import { toCanvas } from 'html-to-image'
import { renderAsync } from 'docx-preview'
import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, scaleForTarget } from '../raster'
import { nextId } from './pdf'

/** 加载 Word(.docx)：docx-preview 分页渲染后栅格化每一页 */
export async function loadDocxPages(data: Uint8Array): Promise<PageItem[]> {
  const container = document.createElement('div')
  container.style.cssText = 'position:fixed;left:-100000px;top:0;z-index:-1;pointer-events:none;'
  document.body.appendChild(container)

  const sourceId = nextId('src')
  const pages: PageItem[] = []

  try {
    await renderAsync(data.slice().buffer as ArrayBuffer, container, undefined, {
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      useBase64URL: true,
      trimXmlDeclaration: true
    })

    const sections = Array.from(container.querySelectorAll<HTMLElement>('.docx-wrapper > section.docx'))
    if (sections.length === 0) {
      throw new Error('无法解析 Word 文档内容（可能不是有效的 .docx 文件）')
    }

    for (let i = 0; i < sections.length; i++) {
      const sec = sections[i]
      // docx-preview 以 96DPI 渲染，页面尺寸由内联样式给出
      const layoutW = parseFloat(sec.style.width) || 794
      const layoutH = parseFloat(sec.style.height) || 1123

      const canvas = createWhiteCanvas(layoutW, layoutH)
      const snapshot = await toCanvas(sec, {
        pixelRatio: scaleForTarget(Math.max(layoutW, layoutH)),
        backgroundColor: '#ffffff',
        cacheBust: true
      })
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(snapshot, 0, 0, canvas.width, canvas.height)
      const bitmap = await canvasToBitmap(canvas)

      pages.push({
        id: nextId('pg'),
        sourceId,
        sourcePage: i + 1,
        kind: 'docx',
        rotation: 0,
        url: bitmap.url,
        wpx: bitmap.wpx,
        hpx: bitmap.hpx,
        wmm: (layoutW * MM_PER_INCH) / 96,
        hmm: (layoutH * MM_PER_INCH) / 96
      })
    }
  } finally {
    container.remove()
  }

  return pages
}
