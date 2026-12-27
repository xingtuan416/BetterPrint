import type { ScanEnhancePreset } from '../../../shared/ipc'
import { enhanceScanPixels } from './scanEnhance'

interface EnhanceWorkerRequest {
  id: number
  buffer: ArrayBuffer
  width: number
  height: number
  preset: ScanEnhancePreset
  strength: number
}

interface WorkerGlobalScopeLike {
  addEventListener(type: 'message', listener: (e: MessageEvent<EnhanceWorkerRequest>) => void): void
  postMessage(message: unknown, transfer?: Transferable[]): void
}

const workerScope = self as unknown as WorkerGlobalScopeLike

workerScope.addEventListener('message', (e: MessageEvent<EnhanceWorkerRequest>) => {
  const { id, buffer, width, height, preset, strength } = e.data
  try {
    const input = new Uint8ClampedArray(buffer)
    const out = enhanceScanPixels(input, width, height, preset, strength)
    const outBuf = out.buffer as ArrayBuffer
    workerScope.postMessage({ id, ok: true, buffer: outBuf }, [outBuf])
  } catch (err) {
    workerScope.postMessage(
      {
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      },
      []
    )
  }
})
