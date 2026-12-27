import type { PrintStampPayload } from '../../shared/ipc'
import './styles/print.css'

const activeObjectUrls: string[] = []
const DECODE_CONCURRENCY = 8

function clearUrls(): void {
  while (activeObjectUrls.length > 0) {
    const u = activeObjectUrls.pop()
    if (u) URL.revokeObjectURL(u)
  }
}

/** 隐藏窗口下 rAF 可能被 Chromium 暂停：结合强制回流与短超时避免 30s 死锁 */
function flushPaint(): Promise<void> {
  void document.body.offsetHeight
  return new Promise((resolve) => {
    let settled = false
    const done = (): void => {
      if (settled) return
      settled = true
      clearTimeout(fallbackTimer)
      resolve()
    }
    const fallbackTimer = window.setTimeout(done, 60)
    requestAnimationFrame(() => requestAnimationFrame(done))
  })
}

async function decodeImagesWithLimit(imgs: HTMLImageElement[]): Promise<void> {
  let failed = 0
  let cursor = 0
  const workers = Array.from({ length: Math.min(DECODE_CONCURRENCY, imgs.length) }, async () => {
    while (cursor < imgs.length) {
      const idx = cursor++
      try {
        await imgs[idx].decode()
      } catch {
        failed++
      }
    }
  })
  await Promise.all(workers)
  if (failed > 0) {
    throw new Error(`有 ${failed} 张页面图像解码失败，已取消打印以防输出空白页`)
  }
}

function applyStampPosition(el: HTMLElement, st: PrintStampPayload, sheetWmm: number, sheetHmm: number): void {
  const [vertical, horizontal] = st.position.split('-')
  el.style.position = 'absolute'
  if (vertical === 'top') el.style.top = `${st.boxY + st.marginMm}mm`
  else el.style.bottom = `${sheetHmm - (st.boxY + st.boxH) + st.marginMm}mm`

  if (horizontal === 'left') el.style.left = `${st.boxX + st.marginMm}mm`
  else if (horizontal === 'right') el.style.right = `${sheetWmm - (st.boxX + st.boxW) + st.marginMm}mm`
  else {
    el.style.left = `${st.boxX + st.boxW / 2}mm`
    el.style.transform = 'translateX(-50%)'
  }
}

window.printApi.onPrintRender(async ({ jobId, payload }) => {
  try {
    clearUrls()
    const root = document.getElementById('print-root')
    if (!root) throw new Error('打印容器未找到')
    root.textContent = ''

    if (!Number.isFinite(payload.wmm) || !Number.isFinite(payload.hmm) || payload.wmm <= 0 || payload.hmm <= 0) {
      throw new Error('无效的打印纸张尺寸')
    }

    let styleEl = document.getElementById('print-page-rule') as HTMLStyleElement | null
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.id = 'print-page-rule'
      document.head.appendChild(styleEl)
    }
    // 实体打印由 webContents.print({ pageSize, landscape }) 驱动纸型与方向，避免与 @page size 冲突；
    // printToPDF 仍声明精确 @page size 以配合 preferCSSPageSize: true。
    styleEl.textContent = payload.forPhysicalPrint
      ? '@page { margin: 0; }'
      : `@page { size: ${payload.wmm}mm ${payload.hmm}mm; margin: 0; }`

    const urlMap = new Map<string, string>()
    if (payload.imageUrls) {
      for (const [key, url] of Object.entries(payload.imageUrls)) {
        urlMap.set(key, url)
      }
    }
    if (payload.images) {
      for (const [key, bytes] of Object.entries(payload.images)) {
        if (urlMap.has(key)) continue
        const view =
          bytes.buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
            ? bytes
            : bytes.slice()
        const url = URL.createObjectURL(new Blob([view.buffer as ArrayBuffer], { type: 'image/jpeg' }))
        activeObjectUrls.push(url)
        urlMap.set(key, url)
      }
    }

    const imgs: HTMLImageElement[] = []
    for (const sheet of payload.sheets) {
      const sheetEl = document.createElement('div')
      sheetEl.className = payload.grayscale ? 'sheet grayscale' : 'sheet'
      sheetEl.style.width = `${sheet.wmm}mm`
      // 扣除 0.5px 亚像素余量，防止 A4/A3 在浮点转整点时溢出产生空白分页破坏双面对齐
      sheetEl.style.height = `calc(${sheet.hmm}mm - 0.5px)`

      for (const pl of sheet.placements) {
        const src = urlMap.get(pl.imageKey)
        if (!src) throw new Error(`缺少打印图像资源：${pl.imageKey}`)
        const pgEl = document.createElement('div')
        pgEl.className = 'pg'
        pgEl.style.left = `${pl.cellX}mm`
        pgEl.style.top = `${pl.cellY}mm`
        pgEl.style.width = `${pl.cellW}mm`
        pgEl.style.height = `${pl.cellH}mm`

        const img = document.createElement('img')
        img.src = src
        img.alt = ''
        img.decoding = 'async'
        img.style.width = `${pl.renderW}mm`
        img.style.height = `${pl.renderH}mm`
        img.style.left = `${pl.x + pl.w / 2 - pl.cellX}mm`
        img.style.top = `${pl.y + pl.h / 2 - pl.cellY}mm`
        img.style.transform = `translate(-50%, -50%) rotate(${pl.rotation}deg)`
        imgs.push(img)
        pgEl.appendChild(img)
        sheetEl.appendChild(pgEl)
      }

      for (const st of sheet.stamps) {
        const span = document.createElement('span')
        span.className = 'pagenum'
        span.textContent = st.text
        span.style.fontSize = `${st.sizePt}pt`
        applyStampPosition(span, st, sheet.wmm, sheet.hmm)
        sheetEl.appendChild(span)
      }

      root.appendChild(sheetEl)
    }

    await flushPaint()
    await decodeImagesWithLimit(imgs)
    await flushPaint()
    window.printApi.notifyPrintReady(jobId)
  } catch (err) {
    window.printApi.notifyPrintReady(jobId, err instanceof Error ? err.message : String(err))
  }
})

window.addEventListener('beforeunload', clearUrls)
