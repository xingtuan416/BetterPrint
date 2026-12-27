<div align="center">

<img src="build/icon.png" width="88" alt="BetterPrint" />

# BetterPrint

**English** | [简体中文](README.md)

**Manual duplex printing, made simple.**

No auto-duplex printer? Print double-sided in one click.

[Download](https://github.com/xingtuan416/BetterPrint/releases/latest) · [Issues](https://github.com/xingtuan416/BetterPrint/issues) · [Roadmap](docs/IMPROVEMENT_PLAN.md)

[![Release](https://img.shields.io/github/v/release/xingtuan416/BetterPrint)](https://github.com/xingtuan416/BetterPrint/releases)
[![GitHub Stars](https://img.shields.io/github/stars/xingtuan416/BetterPrint?style=social)](https://github.com/xingtuan416/BetterPrint/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/xingtuan416/BetterPrint?style=social)](https://github.com/xingtuan416/BetterPrint/network/members)
[![License](https://img.shields.io/github/license/xingtuan416/BetterPrint)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS%20%7C%20Linux-lightgrey)

</div>

---

BetterPrint is an open-source desktop printing assistant built primarily for **Windows (with macOS and Linux builds also provided)** that solves one concrete problem: **manual duplex printing on printers without an automatic duplex unit is error-prone**.

The traditional way means calculating front/back page order yourself, guessing ascending vs. reverse order, and fighting the print dialog — one mistake wastes a stack of paper. BetterPrint turns the whole flow into a guided wizard: drop a file to open the wizard automatically, print the front batch silently, follow the reload & flip guide (with an optional **output-direction calibration sheet**), and send the back batch in the right order — plus **per-sheet reprint** if a page jams.

## How it works

<p align="center">
  <img src="docs/images/demo.gif" width="720" alt="Duplex wizard: print fronts, flip prompt, backs print automatically" />
</p>

<div align="center">
<table>
<tr>
<th align="center">① Pick a printer, print fronts</th>
<th align="center">② Reload & flip prompt (with calibration)</th>
<th align="center">③ Done, with per-sheet reprint</th>
</tr>
<tr>
<td><img src="docs/images/step-1.png" alt="Wizard step 1: pick a printer and print the front sides" /></td>
<td><img src="docs/images/step-2.png" alt="Wizard step 2: flip prompt with output direction choice" /></td>
<td><img src="docs/images/step-3.png" alt="Wizard step 3: done" /></td>
</tr>
</table>
</div>

1. **Import** — drop PDF, Word (`.docx` / `.doc`), Excel (`.xlsx` / `.xls`), PowerPoint (`.pptx` / `.ppt`), or image files into the window to merge them into one job; supports **auto-wizard on first import** (toggleable in the right panel) and Windows "Open with" / double-click file associations (installer build);
2. **Print fronts** — the wizard arranges the front sides for your chosen layout and prints silently to the in-app selected printer with no system print dialog;
3. **Flip & calibrate** — when fronts finish, a full-screen prompt guides you to reload the stack; for a first-time printer, print a 1-sheet **calibration page** right inside the wizard to confirm your feed/output direction before printing the whole job;
4. **Print backs & reprint** — based on your printer's output face (face down: reverse order; face up: ascending order), backs are sent in the matching sequence; for odd-sided jobs in reverse order, the wizard reminds you to set aside the last sheet (blank back) before reloading; if a sheet jams, reprint just that sheet and side on the Done screen.

> **Flip-edge rule**: Keep your OS printer driver set to **one-sided** when using the manual duplex wizard. If printing directly to an auto-duplex printer, choose **Flip on Short Edge** for landscape side-by-side layouts (booklet, A3 folded exam, horizontal book) and **Flip on Long Edge** for portrait layouts (standard portrait, vertical book, compact 2-in-1 exam).

## Why not the driver's built-in "manual duplex"?

| | Driver manual duplex | Online booklet tools | BetterPrint |
| --- | --- | --- | --- |
| Automatic front/back sequencing | Some higher-end drivers only; missing on many entry-level models | PDF export only, no print wizard | Works on any printer via guided batches |
| Reload guide & calibration sheet | Rare; no universal calibration sheet | No | Yes — full-screen guide, calibration sheet, odd-page alert |
| Single-sheet reprint after paper jam | No | No | Yes |
| Merge multiple files into one job | No | Partial | Yes (PDF / Office / images mixed) |
| Edit pages before printing | No | No | Yes, with full undo/redo |
| Document privacy | Local | Uploaded to a server | 100% local, never uploaded |

## Download

Grab a package from the [Releases](https://github.com/xingtuan416/BetterPrint/releases) page:

| File | For |
| --- | --- |
| `BetterPrint-x.x.x-x64-Setup.exe` | Windows 10 / 11 installer (Intel / AMD, includes file associations) |
| `BetterPrint-x.x.x-arm64-Setup.exe` | Windows 10 / 11 installer (ARM, includes file associations) |
| `BetterPrint-x.x.x-x64-Portable.exe` | Windows portable (Intel / AMD, standalone) |
| `BetterPrint-x.x.x-arm64-Portable.exe` | Windows portable (ARM, standalone) |
| `BetterPrint-x.x.x-arm64.dmg` | macOS (Apple Silicon) |
| `BetterPrint-x.x.x-x64.dmg` | macOS (Intel) |
| `BetterPrint-x.x.x-x86_64-Linux.AppImage` | Linux x86_64 |
| `BetterPrint-x.x.x-arm64-Linux.AppImage` | Linux ARM64 |

Documents are processed locally and never uploaded. An optional in-app "Check for updates" button only queries the GitHub Releases API.

## More capabilities

Built around the duplex wizard, BetterPrint covers common pre-press workflows:

- **Four print layouts**:
  - **Standard**: 1 / 2 / 4 pages per side (landscape 2-up places pages side-by-side);
  - **Booklet**: pads to a multiple of 4 and imposes in saddle-stitch order (e.g., 8 pages → `[8,1] / [2,7] / [6,3] / [4,5]`), ready to fold and staple;
  - **Book**: 2 pages per side in reading order, vertical (portrait) or horizontal (landscape), with 0–20 mm binding gutter (mirrored to the right on back sides);
  - **Exam paper**: A3 landscape fold (saddle-stitch into a standard A4 folded exam) or compact 2-in-1 (portrait, 2 stacked pages per side).
- **Direct hardware scanning & enhancement**: scan flatbed or ADF multi-page batches via native Windows WIA or Linux/macOS SANE, with Web Worker-accelerated enhancement (`Original`, `Color Doc` shadow whitening, `Crisp B&W`) and hold-to-compare preview.
- **Page editing & keyboard navigation**: replace, swap, insert, delete, clear queue, rotate, drag-to-reorder with make-way animation, page number stamping (6 positions, 3 styles, **per-logical-page / per-sheet** toggle), rubber-band selection, and arrow-key navigation — all undoable (up to 50 steps).
- **Vector PDF export & WYSIWYG preview**: preview matches output; color PDF export embeds PDF source pages as vectors via `pdf-lib` using `CropBox` and cell clipping (selectable text, crisp typography), while encrypted PDFs or grayscale exports automatically fall back to Chromium `printToPDF`.
- **Full Office format support**: `.doc`, `.xls`, `.xlsx`, `.ppt`, and `.pptx` convert locally to PDF with automatic engine fallback (on Windows via Microsoft Office → WPS Office → LibreOffice; on macOS / Linux via LibreOffice); `.docx` uses fast built-in rendering by default, with an optional toggle for exact local conversion.

## Development

Requires Node.js `>= 24` (pinned to the latest Active LTS **Node 26** in `.nvmrc`).

```bash
npm install       # install dependencies
npm run dev       # development mode with HMR
npm run typecheck # strict TypeScript 7 checks for main/preload and renderer
npm test          # run Vitest 5 core engine unit tests
npm run build     # typecheck + electron-vite 6 / Vite 8 production build
npm run dist      # package Windows NSIS installer and portable exe (also dist:mac / dist:linux)
npm run dist:dir  # unpacked Windows build (dist/win-unpacked) for verification
```

> **Mirror tip (mainland China)**: The repo does not commit a mirror `.npmrc` so CI and global contributors aren't affected. Set `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` environment variables (avoids npm 11 custom-key deprecation warnings), and optionally copy [.npmrc.example](.npmrc.example) to a local gitignored `.npmrc` for the npm registry mirror.

Tech stack: Electron 45 (`sandbox: true`, CSP, dedicated hidden print window), electron-vite 6 / Vite 8 (Rolldown), TypeScript 7, React 19, Zustand 5, and Vitest 5; PDF rendering via Mozilla `pdfjs-dist` 6, vector PDF export via `pdf-lib`, built-in `.docx` rendering via `docx-preview` + `html-to-image`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PRD.md](docs/PRD.md), and [CHANGELOG.md](CHANGELOG.md) (in Chinese).

## Roadmap

See [docs/IMPROVEMENT_PLAN.md](docs/IMPROVEMENT_PLAN.md). Current status and next priorities:

- **Implemented (v1.1.0)**: hardware scanning & Web Worker scan enhancement, vector PDF imposition export (`CropBox`, cell clipping, encrypted fallback), per-page/per-sheet page numbering toggle, blank-back multi-copy manual duplex, dedicated hidden print window (explicit paper/orientation/color, zero flicker), cross-platform local Office converter with fallback, paper-matched calibration sheet, single-copy per-sheet reprint, auto-wizard on import, Windows file associations, grid keyboard navigation, in-app update check, Vitest unit tests, and PR CI.
- **Up next**: direct vector printing, visible-window LRU cache for very large documents, silent auto-update (`electron-updater`), watermarks & encrypted PDF passwords, and code signing.

Feedback and feature requests are welcome via [issues](https://github.com/xingtuan416/BetterPrint/issues).

## Known limitations

- `.doc`, `.xls`, `.xlsx`, `.ppt`, `.pptx` and exact `.docx` conversion rely on a locally installed converter (Microsoft Office, WPS Office, or LibreOffice on Windows; LibreOffice on macOS / Linux); if none is installed, export to PDF or `.docx` (built-in renderer) first;
- Built-in `.docx` rendering (`docx-preview`) is approximate; enable "Convert Word with local Office/WPS" (uses Office/WPS/LibreOffice on Windows, or LibreOffice on macOS / Linux) for complex layouts;
- Color PDF export is vector-imposed, whereas direct printing to a physical printer uses Chromium's DOM print pipeline (rasterized up to 2200 px on the long edge, ~190–200 DPI for A4);
- Windows "Open with" / double-click file associations are only registered by the **NSIS installer** (per-user under `HKCU`, no admin rights required), not the Portable build;
- **macOS builds are unsigned / unnotarized**:
  - On **macOS 15 Sequoia and later**, Apple removed the Control-click / right-click → Open bypass: double-click the app once and dismiss the alert, then go to **System Settings → Privacy & Security** and click **Open Anyway** (or run `xattr -cr /Applications/BetterPrint.app` in Terminal);
  - On **macOS 14 Sonoma and earlier**, right-click the app and choose **Open**.

## License

Released under the [GPL-3.0-or-later](LICENSE) license.
