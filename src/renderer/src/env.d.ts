/// <reference types="vite/client" />
import type { AppApi, PrintWindowApi } from '../../shared/ipc'

declare global {
  interface Window {
    api: AppApi
    printApi: PrintWindowApi
  }
}
