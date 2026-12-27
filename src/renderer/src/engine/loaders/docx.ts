import { toCanvas } from 'html-to-image'
import { renderAsync } from 'docx-preview'
import type { PageItem } from '../../types'
import { canvasToBitmap, createWhiteCanvas, MM_PER_INCH, scaleForTarget } from '../raster'
import { nextId } from './store'

/** 1×1 透明 PNG 占位图：防止外链或失效图片被 CSP 拦截后导致 html-to-image 抛出原始 Event 中断整个文档加载 */
const TRANSPARENT_PNG_PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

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
      const rect = sec.getBoundingClientRect()
      const layoutW = rect.width > 10 ? rect.width : 794
      const layoutH = rect.height > 10 ? rect.height : 1123

      const snapshot = await toCanvas(sec, {
        pixelRatio: scaleForTarget(Math.max(layoutW, layoutH)),
        backgroundColor: '#ffffff',
        cacheBust: false,
        skipFonts: true,
        imagePlaceholder: TRANSPARENT_PNG_PLACEHOLDER
      })
      const canvas = createWhiteCanvas(snapshot.width, snapshot.height)
      try {
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(snapshot, 0, 0)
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
      } finally {
        snapshot.width = 0
        snapshot.height = 0
        canvas.width = 0
        canvas.height = 0
      }
    }
  } catch (err) {
    for (const p of pages) URL.revokeObjectURL(p.url)
    if (err instanceof Error) throw err
    throw new Error('Word 页面栅格化失败（可能包含无法加载的外部图片）', { cause: err })
  } finally {
    container.remove()
  }

  return pages
}
