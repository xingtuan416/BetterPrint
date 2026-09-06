# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Vector PDF imposition (selectable text in exported PDFs, native print quality)
- Accurate Word pagination via LibreOffice / MS Word conversion
- Output-direction calibration sheet
- Per-sheet reprint after paper jams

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

[Unreleased]: https://github.com/wezzs0406/BetterPrint/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/wezzs0406/BetterPrint/releases/tag/v1.0.0
