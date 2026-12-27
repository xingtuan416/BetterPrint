import { cpSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'] as const

const ASSET_MIME: Record<string, string> = {
  '.bcmap': 'application/octet-stream',
  '.icc': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8'
}

/** 打包与开发态同步提供 pdfjs-dist 所需的 CMap / Standard Fonts / WASM / ICC 运行时资产 */
function pdfjsAssetsPlugin(): Plugin {
  const pdfjsRoot = resolve('node_modules/pdfjs-dist')
  return {
    name: 'betterprint-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const cleanUrl = (req.url ?? '').split('?')[0].replace(/^\/+/, '')
        const top = cleanUrl.split('/')[0]
        if (!PDFJS_ASSET_DIRS.includes(top as (typeof PDFJS_ASSET_DIRS)[number])) {
          next()
          return
        }
        const target = resolve(pdfjsRoot, cleanUrl)
        if (!target.startsWith(pdfjsRoot + '/') && !target.startsWith(pdfjsRoot + '\\')) {
          res.statusCode = 403
          res.end()
          return
        }
        if (!existsSync(target) || !statSync(target).isFile()) {
          next()
          return
        }
        const mime = ASSET_MIME[extname(target).toLowerCase()] ?? 'application/octet-stream'
        res.setHeader('Content-Type', mime)
        createReadStream(target).pipe(res)
      })
    },
    closeBundle() {
      const outDir = resolve('out/renderer/pdfjs')
      for (const dir of PDFJS_ASSET_DIRS) {
        const src = join(pdfjsRoot, dir)
        if (!existsSync(src)) continue
        const dst = join(outDir, dir)
        mkdirSync(dst, { recursive: true })
        cpSync(src, dst, { recursive: true })
      }
    }
  }
}

export default defineConfig({
  main: {},
  preload: {
    build: {
      rolldownOptions: {
        input: {
          index: resolve('src/preload/index.ts'),
          print: resolve('src/preload/print.ts')
        }
      }
    }
  },
  renderer: {
    plugins: [react(), pdfjsAssetsPlugin()],
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    build: {
      rolldownOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          print: resolve('src/renderer/print.html')
        },
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor', test: /[\\/]node_modules[\\/](react|react-dom|zustand)[\\/]/ },
              { name: 'pdfjs', test: /[\\/]node_modules[\\/]pdfjs-dist[\\/]/ },
              { name: 'pdflib', test: /[\\/]node_modules[\\/]pdf-lib[\\/]/ },
              { name: 'docx', test: /[\\/]node_modules[\\/](docx-preview|html-to-image|jszip)[\\/]/ }
            ]
          }
        }
      }
    }
  }
})
