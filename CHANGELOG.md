# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-27

### Added

- **Hardware scanner & real-time scan enhancement** — direct flatbed and ADF multi-page scanning via native Windows WIA 1.0/2.0 (`resources/scripts/scan.ps1`) and Linux/macOS SANE (`scanimage`), paired with a Web Worker-accelerated enhancement engine (`original`, `color-doc`, `bw-doc`) and hold-to-compare preview.
- **Per-page / per-sheet page numbering scope** — added `scope` selector (`按逻辑页` / `按整张纸`) driven by a single stamp engine shared across preview, hidden print window, and vector PDF export.
- **Cross-platform Office conversion pipeline** — converts `.doc`, `.xls`, `.xlsx`, `.ppt`, and `.pptx` to PDF locally with automatic per-chain fallback (Windows: MS Office COM → WPS Office COM → LibreOffice; macOS / Linux: LibreOffice `soffice --headless` with isolated per-job profiles); includes an optional toggle for exact `.docx` pagination.
- **Vector PDF imposition export** — embeds PDF source pages as native vectors via `pdf-lib` using `CropBox` and cell clipping (selectable text, native sharpness), while cleanly falling back to Chromium `printToPDF` for encrypted PDFs or grayscale export.
- **Output-direction calibration sheet** — built-in 2-pass calibration page matching the active paper size & orientation inside the duplex wizard.
- **Per-sheet reprint & blank-back multi-copy duplex** — reprint any specific physical sheet's front or back (always 1 copy) directly from the completion screen; multi-copy manual duplex automatically pads blank backs on odd-sided jobs so every copy aligns cleanly on flip.
- **Drop-to-wizard & OS file associations** — auto-opens the duplex wizard on first import (toggleable in right panel); registers `.pdf` / `.docx` / `.doc` / `.xls` / `.xlsx` / `.ppt` / `.pptx` file associations across Windows NSIS (ASCII ProgIDs), macOS (`Viewer`/`Alternate`), and Linux (`.desktop` MIME types), adds a one-click queue clear button, custom page-range validation feedback, and accurate Office file badges in the source panel.
- **Grid keyboard navigation** — navigate thumbnails with Arrow keys / `Home` / `End`, extend selection with `Shift` + Arrow, and open single-page preview with `Enter`.
- **In-app update check** — queries GitHub Releases API (with SemVer prerelease comparison) to notify when a newer version is available.
- **Automated unit tests & CI** — added Vitest suite (`tests/`) covering imposition layouts, page numbers, print rules, vector PDF export, converter/updater, scanner/enhancement, drag reordering, and path security, plus `.github/workflows/ci.yml` on push/PR (with `typecheck` covering `tests/`).

### Changed

- **Dedicated hidden print window** — replaced main-window printing with an isolated hidden `BrowserWindow` (`src/main/services/print.ts` + `print.html`) explicitly passing `pageSize` / `landscape` / `color` / `collate`, guarding against unexpected window termination, and applying per-sheet grayscale filters.
- **Lean installer packaging** — moved renderer-only bundled dependencies to `devDependencies` and excluded `node_modules/**` in `electron-builder.yml`, cutting ~64 MB of redundant files from `app.asar`.
- **Toolchain & Node 26 Active LTS upgrade** — upgraded to Node 26 Active LTS (`.nvmrc` + `engines >= 24`), Electron 45, electron-vite 6, Vite 8 (Rolldown `codeSplitting.groups`), Vitest 5, TypeScript 7, React 19, `pdfjs-dist` 6, `electron-builder` 26, and GitHub Actions `checkout@v7` / `setup-node@v7`; removed deprecated custom mirror keys from repo `.npmrc` in favor of environment variables + `.npmrc.example`.
- **Modular codebase architecture** — introduced `src/shared/` (`ipc.ts`, `formats.ts`) as the single source of truth for IPC contracts and supported extensions across main/preload/renderer; split `src/main/` into `security.ts`, `openQueue.ts`, `services/{convert,print,scanner,settings,updater}.ts`, and `ipc/index.ts`; reorganized `src/renderer/src/` by domain (`features/{workspace,pages,print,scan}/`, `hooks/useAppEffects.ts`, `stores/{docStore,importService,assetGc,uiStore}.ts`) and modular stylesheets; switched `TitleBar` to dynamic version with macOS native window controls & standard app menu, and `release.yml` to per-tag dynamic release notes.
- **O(1) structural-sharing undo snapshots & serialized imports** — undo/redo snapshots share immutable `pages` / `sources` array references, `assetGc` short-circuits on unchanged references, and concurrent imports/edits merge functionally without clobbering state.
- **Duplex wizard guidance** — synced default/fallback printer immediately to settings, clarified physical sheet count vs. side count, added multi-copy blank-back alignment guidance, and guarded active printing against accidental `Esc` dismissal.

### Security

- Enabled `sandbox: true` on both main and hidden print windows, added prod/dev Content-Security-Policy headers, restricted `will-navigate` strictly to the app's own HTML / dev origin (plus global drop-navigation prevention), enforced interactive path authorization + UNC network-path rejection + pre-read `stat` & 256 MB cap on `file:read`, disabled Office COM macros (`AutomationSecurity = 3`) and dialogs during conversion, validated IPC payload parameters, removed unused IPC channels, and switched settings persistence to atomic writes.

### Fixed

- Fixed overlapping page number stamps in multi-page imposition modes (booklet, book, exam, 2-up, 4-up) across preview, hidden print window, and vector PDF export.
- Fixed built-in `.docx` loader squashing A4 pages horizontally by 25% (`pt` vs `px` and `minHeight` measurement) and discarding high-DPI `pixelRatio` rendering.
- Fixed MS PowerPoint COM conversion failing unconditionally on `Visible = $false`, concurrent conversion filename/profile collisions, and orphaned Office processes on timeout.
- Fixed Windows WIA 2.0 ADF selection accidentally looping 100 scans on flatbed and Linux/macOS SANE ADF discarding scanned pages on end-of-feeder `SANE_STATUS_NO_DOCS` exit.
- Fixed landscape 2-up standard layout stacking vertically instead of side-by-side, book-mode binding gutter not mirroring to the right edge on back sides, and zoomed/actual-size pages bleeding across adjacent cells.
- Fixed encrypted PDFs silently producing blank/corrupted pages in vector PDF export (`ignoreEncryption: true`) and source PDF `CropBox` mismatches.
- Fixed startup race between `loadSettings` and `takeOpenFiles`, duplicate file replays in `openQueue`, macOS `open-file` with no open window, and lost settings on immediate window close.
- Fixed `replacePage` leaving ghost source entries and leaking extra-page Blob URLs, toolbar preview button invisibly locking keyboard shortcuts on empty ranges, `ScanModal` stuck enhancing badge, drag-reorder midpoint flicker, and unclipped context menus.
- Fixed memory leak where raw PDF bytes cached in `pdfSourceStore` were never released after removing or clearing documents; now pruned automatically alongside Blob URL reclamation.
- Fixed inverted duplex flip-edge hints: landscape layouts (booklet, A3 folded exam, horizontal book) now correctly recommend **Flip on Short Edge** (`沿短边翻转`), while portrait layouts (vertical book, compact 2-in-1 exam) recommend **Flip on Long Edge** (`沿长边翻转`).
- Fixed vector PDF export coordinate mapping (PDF bottom-left Y-axis flip, 90° CCW rotation X-anchor, source PDF `/Rotate` handling, and page-number margin alignment).
- Fixed grayscale export/printing behavior in the dedicated print window.
- Fixed compact exam layout inheriting `bookDirection` when book mode was previously set to horizontal.
- Fixed drag-and-drop and insert/replace file pickers missing `.doc` / `.xls` / `.xlsx` / `.ppt` / `.pptx` extensions.
- Fixed per-sheet reprint upper bound using total sides instead of physical sheets, prevented reprinting blank backs on odd-sided jobs, and forced single-copy output when reprinting.
- Cleaned up temporary converted PDF files in the OS temp folder after conversion.

## [1.0.0] - 2026-09-06

First public release.

### Added

- **Manual duplex printing wizard** — splits the job into front/back batches, prompts
  you to flip the stack when fronts finish (with a flip animation guide), and orders the
  backs automatically based on the printer's output direction (printed face down / up).
- **In-app printer selection** with silent direct printing — no system print dialog.
- **Four print layouts**: standard (1 / 2 / 4 pages per sheet), booklet (saddle-stitch
  ordering), book (2-up in reading order), exam paper (A3 landscape fold / compact 2-in-1).
- **Page editing**: replace, swap, insert, delete, rotate, drag-to-reorder with
  make-way animation, page number stamping, full undo/redo.
- **Print preview** (WYSIWYG) and same-layout PDF export.
- **Import**: PDF, Word (.docx), images (PNG / JPG / WEBP); multiple files merge into
  one job; drag-and-drop; recent files.
- **Modern UI**: frameless window, light/dark themes, rubber-band selection, keyboard
  shortcuts.
- Documents are processed locally — nothing is uploaded.

[Unreleased]: https://github.com/xingtuan416/BetterPrint/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/xingtuan416/BetterPrint/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/xingtuan416/BetterPrint/releases/tag/v1.0.0
