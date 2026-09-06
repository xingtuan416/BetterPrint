<div align="center">

<img src="build/icon.png" width="88" alt="BetterPrint" />

# BetterPrint

**Manual duplex printing, made simple.**

No auto-duplex printer? Print double-sided in one click.

[Download](https://github.com/wezzs0406/BetterPrint/releases/latest) · [Issues](https://github.com/wezzs0406/BetterPrint/issues) · [Roadmap](docs/IMPROVEMENT_PLAN.md)

[![Release](https://img.shields.io/github/v/release/wezzs0406/BetterPrint)](https://github.com/wezzs0406/BetterPrint/releases)
[![GitHub Stars](https://img.shields.io/github/stars/wezzs0406/BetterPrint?style=social)](https://github.com/wezzs0406/BetterPrint/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/wezzs0406/BetterPrint?style=social)](https://github.com/wezzs0406/BetterPrint/network/members)
[![License](https://img.shields.io/github/license/wezzs0406/BetterPrint)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-lightgrey)

**English** | [简体中文](README.md)

</div>

---

BetterPrint is a Windows desktop app that solves one specific problem: **manual duplex printing on printers without an automatic duplex unit is error-prone**.

The traditional way means calculating page order yourself, choosing between ascending and descending order, and fighting the print dialog — one mistake wastes a stack of paper. BetterPrint turns the whole thing into a wizard: it splits the job into front and back sides, reminds you to flip the stack when the fronts are done, and orders the backs correctly for your printer's output direction. You just flip the paper when told to.

## How it works

<p align="center">
  <img src="docs/images/demo.gif" width="720" alt="Duplex wizard: print fronts, flip prompt, backs print automatically" />
</p>

<div align="center">
<table>
<tr>
<th align="center">① Pick a printer, print fronts</th>
<th align="center">② Flip prompt when fronts finish</th>
<th align="center">③ Backs print automatically</th>
</tr>
<tr>
<td><img src="docs/images/step-1.png" alt="Wizard step 1: pick a printer and print the front sides" /></td>
<td><img src="docs/images/step-2.png" alt="Wizard step 2: flip prompt with output direction choice" /></td>
<td><img src="docs/images/step-3.png" alt="Wizard step 3: done" /></td>
</tr>
</table>
</div>

1. **Import** — drop PDF, Word or image files into the window; merge multiple files into one job;
2. **Print fronts** — the wizard orders the front sides for you and prints silently to the printer chosen in-app, no system print dialog involved;
3. **Flip** — when the fronts finish, a full-screen prompt with a flip animation tells you to take the stack and flip it as a whole;
4. **Print backs** — based on your printer's output direction (printed face down / up), the backs are sent in reverse or ascending order automatically, so every page lands on its blank side.

## Why not the driver's built-in "manual duplex"?

| | Driver manual duplex | Online booklet tools | BetterPrint |
| --- | --- | --- | --- |
| Calculate page order yourself | Yes, error-prone | — | No, handled by the wizard |
| Flip reminder | No | No | Yes, full-screen guide |
| Output-direction order handling | No | No | Yes, automatic |
| Merge multiple files into one job | No | Partial | Yes |
| Edit pages before printing | No | No | Yes |
| Document privacy | Local | Uploaded to a server | Local, never uploaded |

## Download

Grab an installer from the [Releases](https://github.com/wezzs0406/BetterPrint/releases) page:

| File | For |
| --- | --- |
| `BetterPrint-x.x.x-x64-Setup.exe` | Windows 10 / 11 installer (Intel / AMD) |
| `BetterPrint-x.x.x-arm64-Setup.exe` | Windows 10 / 11 installer (ARM) |
| `BetterPrint-x.x.x-x64-Portable.exe` | Windows portable (Intel / AMD) |
| `BetterPrint-x.x.x-arm64-Portable.exe` | Windows portable (ARM) |
| `BetterPrint-x.x.x-arm64.dmg` | macOS (Apple Silicon) |
| `BetterPrint-x.x.x-x64.dmg` | macOS (Intel) |
| `BetterPrint-x.x.x-x86_64-Linux.AppImage` | Linux x86_64 |
| `BetterPrint-x.x.x-arm64-Linux.AppImage` | Linux ARM64 |

Documents are processed locally and never uploaded.

## More capabilities

Built around the duplex wizard, BetterPrint also covers common pre-press needs:

- **Four print layouts**: standard (1 / 2 / 4 pages per sheet), booklet (saddle-stitch ordering, fold and bind), book (2-up in reading order), exam paper (A3 landscape fold / compact 2-in-1);
- **Page editing**: replace, swap, insert, delete, rotate, drag-to-reorder (neighbors slide aside), page number stamping — all undoable;
- **WYSIWYG**: the print preview matches the output exactly, and you can export the same layout as a PDF.

## Development

```bash
npm install     # dependencies (.npmrc pins an Electron mirror for CN networks)
npm run dev     # development mode with HMR
npm run build   # typecheck + production build
npm run dist    # package Windows installers
```

Built with Electron, electron-vite, TypeScript and React 18; PDF rendering via Mozilla pdf.js, Word via docx-preview. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the architecture and [docs/PRD.md](docs/PRD.md) for the product spec.

## Roadmap

See [docs/IMPROVEMENT_PLAN.md](docs/IMPROVEMENT_PLAN.md). Up next:

- Vector PDF imposition (selectable text, native-quality print output)
- Accurate Word pagination (auto-detect LibreOffice / MS Word and convert)
- Output-direction calibration sheet, per-sheet reprint after jams
- Official macOS / Linux builds and auto-update

Feedback and feature requests are welcome via [issues](https://github.com/wezzs0406/BetterPrint/issues).

## Known limitations

- Legacy `.doc` (97-2003) is not supported — save as `.docx` first;
- Word rendering is approximate; complex layouts may differ slightly from Word's own output;
- Pages are printed as ~200 DPI bitmaps; vector PDF output is on the roadmap;
- macOS builds are unsigned — right-click and choose "Open" on first launch.

## License

Released under the [GPL-3.0](LICENSE) license.
