import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => '/tmp'
  }
}))

import {
  mapScannerError,
  parsePngDpi,
  parseSaneDeviceList,
  parseSaneOptionChoices,
  parseWiaDeviceList
} from '../src/main/services/scanner'

function buildPngWithPhys(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254)
  // PNG 8B signature + 21B pHYs chunk (4 len + 4 type + 9 data + 4 crc) + 12B IEND
  const buf = new Uint8Array(8 + 21 + 12)
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  const view = new DataView(buf.buffer)
  view.setUint32(8, 9, false)
  buf.set([0x70, 0x48, 0x59, 0x73], 12) // 'pHYs'
  view.setUint32(16, ppm, false)
  view.setUint32(20, ppm, false)
  buf[24] = 1 // meters
  view.setUint32(29, 0, false)
  buf.set([0x49, 0x45, 0x4e, 0x44], 33) // 'IEND'
  return buf
}

describe('scanner service parsers & error mapping', () => {
  it('parses Windows WIA JSON device list cleanly (array and single object)', () => {
    const rawArray = JSON.stringify([
      { id: '{6BDD1FC6}\\0001', name: 'Canon TS3300 series', manufacturer: 'Canon', hasFeeder: false },
      { id: '{6BDD1FC6}\\0002', name: '惠普 HP LaserJet M126a', manufacturer: 'HP', hasFeeder: true }
    ])
    expect(parseWiaDeviceList(rawArray)).toEqual([
      { id: '{6BDD1FC6}\\0001', name: 'Canon TS3300 series', manufacturer: 'Canon', hasFeeder: false },
      { id: '{6BDD1FC6}\\0002', name: '惠普 HP LaserJet M126a', manufacturer: 'HP', hasFeeder: true }
    ])

    const rawSingle = JSON.stringify({
      id: '{6BDD1FC6}\\0009',
      name: 'Epson DS-530',
      manufacturer: 'Epson',
      hasFeeder: true
    })
    expect(parseWiaDeviceList(rawSingle)).toEqual([
      { id: '{6BDD1FC6}\\0009', name: 'Epson DS-530', manufacturer: 'Epson', hasFeeder: true }
    ])
    expect(parseWiaDeviceList('')).toEqual([])
    expect(parseWiaDeviceList('[]')).toEqual([])
  })

  it('parses Linux/macOS SANE scanimage output lines', () => {
    const out = [
      'pixma:04A91854_12345||Canon PIXMA TS3300||Canon',
      'hpaio:/usb/HP_LaserJet_M126a||HP LaserJet M126a||HP',
      ''
    ].join('\n')
    expect(parseSaneDeviceList(out)).toEqual([
      { id: 'pixma:04A91854_12345', name: 'Canon PIXMA TS3300', manufacturer: 'Canon', hasFeeder: true },
      { id: 'hpaio:/usb/HP_LaserJet_M126a', name: 'HP LaserJet M126a', manufacturer: 'HP', hasFeeder: true }
    ])
  })

  it('maps official wiadef.h WIA HRESULTs and SANE hardware errors accurately', () => {
    expect(mapScannerError('WIA_ERROR_NO_FEEDER')).toContain('不支持自动输稿器')
    expect(mapScannerError('WIA_TRANSFER_FAILED [0x80210002]: jam')).toContain('卡纸')
    expect(mapScannerError('WIA_TRANSFER_FAILED [0x80210003]: paper empty')).toContain('输稿器')
    expect(mapScannerError('0x80210005 OFFLINE')).toContain('离线')
    expect(mapScannerError('0x80210006 device busy')).toContain('正忙')
    expect(mapScannerError('0x80210007 WARMING_UP')).toContain('预热')
    expect(mapScannerError('0x80210008 USER_INTERVENTION')).toContain('人工干预')
    expect(mapScannerError('0x80210010 COVER_OPEN')).toContain('盖板')
    expect(mapScannerError('WIA_ERROR_NO_DEVICE')).toContain('未找到可用扫描仪')
  })

  it('extracts SANE source and mode choices including values containing brackets and = syntax', () => {
    const sample = `
      Some description mentioning --mode should not match
      --mode Black & White|Gray[Error Diffusion]|True Gray|24bit Color|24bit Color[Fast] [24bit Color]
      --source=Flatbed|Automatic Document Feeder [Flatbed]
    `
    expect(parseSaneOptionChoices(sample, 'mode')).toEqual([
      'Black & White',
      'Gray[Error Diffusion]',
      'True Gray',
      '24bit Color',
      '24bit Color[Fast]'
    ])
    expect(parseSaneOptionChoices(sample, 'source')).toEqual(['Flatbed', 'Automatic Document Feeder'])
  })

  it('parses physical DPI from PNG pHYs chunks accurately', () => {
    expect(parsePngDpi(buildPngWithPhys(300))).toBe(300)
    expect(parsePngDpi(buildPngWithPhys(600))).toBe(600)
    expect(parsePngDpi(new Uint8Array([1, 2, 3]))).toBeUndefined()
  })
})
