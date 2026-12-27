# BetterPrint Windows WIA scanner script.
# Called by the main process (scanner.ts). Enumerates scanners and acquires pages
# using built-in Windows Image Acquisition (WIA) COM interfaces (zero third-party deps).
param(
  [Parameter(Mandatory = $true)][ValidateSet('list', 'scan')][string]$Action,
  [string]$DeviceId = '',
  [int]$Dpi = 200,
  [ValidateSet('color', 'gray', 'bw')][string]$ColorMode = 'color',
  [ValidateSet('flatbed', 'feeder')][string]$Source = 'flatbed',
  [string]$OutputDir = '',
  [string]$ResultFile = '',
  [switch]$UseSystemDialog
)

$ErrorActionPreference = 'Stop'
# 避免无控制台句柄（windowsHide: true）环境下 SetConsoleOutputCP 抛 IOException 中断脚本
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$OutputEncoding = [System.Text.Encoding]::UTF8

# WIA constants
$WIA_DEVICE_TYPE_SCANNER = 1
$WIA_FORMAT_BMP = '{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}'
$WIA_FORMAT_PNG = '{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}'
$WIA_BIAS_MAXIMIZE_QUALITY = 131072 # 0x20000 (WiaImageBias.MaximizeQuality)
$WIA_PROP_DOC_HANDLING_CAP = 3086
$WIA_PROP_DOC_HANDLING_SEL = 3088
$WIA_PROP_PAGES = 3096
$WIA_PROP_ITEM_NAME = 4098
$WIA_PROP_DATATYPE = 4103
$WIA_PROP_DEPTH = 4104
$WIA_PROP_ITEM_CATEGORY = 4125
$WIA_PROP_CURRENT_INTENT = 6146
$WIA_PROP_HRES = 6147
$WIA_PROP_VRES = 6148
$WIA_PROP_XPOS = 6149
$WIA_PROP_YPOS = 6150
$WIA_PROP_XEXTENT = 6151
$WIA_PROP_YEXTENT = 6152
$WIA_CAP_FEEDER = 1
$WIA_SEL_FEEDER = 1
$WIA_SEL_FLATBED = 2
$WIA_CATEGORY_FLATBED = '{FB607B1F-43F3-488B-855B-FB703EC342A6}'
$WIA_CATEGORY_FEEDER = '{FE131934-F84C-42AD-8DA4-6129CDDD7288}'

function Emit-JsonResult([string]$Json) {
  if ($ResultFile) {
    $parent = Split-Path -Parent $ResultFile
    if ($parent -and -not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    [System.IO.File]::WriteAllText($ResultFile, $Json, [System.Text.UTF8Encoding]::new($false))
  } else {
    Write-Output $Json
  }
}

function Release-ComSafe($obj) {
  if ($null -ne $obj) {
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($obj) | Out-Null } catch {}
  }
}

function Get-DeepHResultHex($exception) {
  $ex = $exception
  while ($null -ne $ex -and $null -ne $ex.InnerException) {
    $ex = $ex.InnerException
  }
  if ($null -ne $ex -and $ex.HResult) {
    return ('0x{0:X8}' -f ($ex.HResult -band 0xFFFFFFFF))
  }
  return ''
}

function Get-WiaPropValue($props, $key) {
  try {
    foreach ($p in $props) {
      if ($p.Name -eq $key -or $p.PropertyID -eq $key) {
        return $p.Value
      }
    }
  } catch {}
  return $null
}

function Find-WiaSourceItems($device) {
  $flatbed = $null
  $feeder = $null
  for ($k = 1; $k -le $device.Items.Count; $k++) {
    $it = $device.Items.Item($k)
    $cat = [string](Get-WiaPropValue $it.Properties $WIA_PROP_ITEM_CATEGORY)
    $iname = [string](Get-WiaPropValue $it.Properties $WIA_PROP_ITEM_NAME)
    if ($cat -ieq $WIA_CATEGORY_FEEDER -or $iname -match 'feeder|adf') {
      if ($null -eq $feeder) { $feeder = $it } else { Release-ComSafe $it }
    } elseif ($cat -ieq $WIA_CATEGORY_FLATBED -or $iname -match 'flatbed') {
      if ($null -eq $flatbed) { $flatbed = $it } else { Release-ComSafe $it }
    } else {
      Release-ComSafe $it
    }
  }
  return @{ Flatbed = $flatbed; Feeder = $feeder }
}

function Set-WiaPropSafe($props, [int]$propId, $desiredValue) {
  try {
    foreach ($p in $props) {
      if ($p.PropertyID -eq $propId) {
        if ($p.IsReadOnly) { return }
        $val = $desiredValue
        try {
          if ($p.SubType -eq 1) {
            if ($val -lt $p.SubTypeMin) { $val = $p.SubTypeMin }
            if ($val -gt $p.SubTypeMax) { $val = $p.SubTypeMax }
          } elseif ($p.SubType -eq 2 -and $p.SubTypeValues.Count -gt 0) {
            $best = $p.SubTypeValues.Item(1)
            $bestDiff = [Math]::Abs([double]$best - [double]$val)
            for ($k = 1; $k -le $p.SubTypeValues.Count; $k++) {
              $cand = $p.SubTypeValues.Item($k)
              $diff = [Math]::Abs([double]$cand - [double]$val)
              if ($diff -lt $bestDiff) {
                $best = $cand
                $bestDiff = $diff
              }
            }
            $val = $best
          }
        } catch {}
        $p.Value = $val
        return
      }
    }
  } catch {}
}

function Set-WiaPropMax($props, [int]$propId) {
  try {
    foreach ($p in $props) {
      if ($p.PropertyID -eq $propId) {
        if ($p.IsReadOnly) { return }
        if ($p.SubType -eq 1 -and $p.SubTypeMax -gt 0) {
          $p.Value = $p.SubTypeMax
        }
        return
      }
    }
  } catch {}
}

function Transfer-WiaItem($item) {
  # 优先探测驱动是否原生支持 PNG，否则使用无参默认或 BMP 传输（避免 BMP-only 驱动报 E_INVALIDARG）
  $supportsPng = $false
  try {
    foreach ($fmt in $item.Formats) {
      if ([string]$fmt -ieq $WIA_FORMAT_PNG) {
        $supportsPng = $true
        break
      }
    }
  } catch {}

  if ($supportsPng) {
    try { return $item.Transfer($WIA_FORMAT_PNG) } catch {}
  }
  try {
    return $item.Transfer($WIA_FORMAT_BMP)
  } catch {
    return $item.Transfer()
  }
}

function Save-WiaImageAsPng($imgFile, [string]$targetPath) {
  $ip = $null
  $converted = $null
  try {
    if ($imgFile.FormatID -eq $WIA_FORMAT_PNG) {
      $imgFile.SaveFile($targetPath)
      return
    }
    $ip = New-Object -ComObject WIA.ImageProcess
    $ip.Filters.Add($ip.FilterInfos.Item('Convert').FilterID)
    $ip.Filters.Item(1).Properties.Item('FormatID').Value = $WIA_FORMAT_PNG
    $converted = $ip.Apply($imgFile)
    $converted.SaveFile($targetPath)
    return
  } catch {
    $rawPath = "$targetPath.raw"
    $imgFile.SaveFile($rawPath)
    try {
      Add-Type -AssemblyName System.Drawing
      $bmp = [System.Drawing.Image]::FromFile($rawPath)
      try {
        $bmp.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $bmp.Dispose()
      }
    } finally {
      if (Test-Path $rawPath) { Remove-Item -Force $rawPath -ErrorAction SilentlyContinue }
    }
  } finally {
    Release-ComSafe $converted
    Release-ComSafe $ip
  }
}

$dm = New-Object -ComObject WIA.DeviceManager

try {
  if ($Action -eq 'list') {
    $list = @()
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    for ($i = 1; $i -le $dm.DeviceInfos.Count; $i++) {
      $info = $dm.DeviceInfos.Item($i)
      try {
        if ($info.Type -ne $WIA_DEVICE_TYPE_SCANNER) { continue }
        $name = Get-WiaPropValue $info.Properties 'Name'
        if (-not $name) { $name = Get-WiaPropValue $info.Properties 'Description' }
        if (-not $name) { $name = $info.DeviceID }
        $mfr = Get-WiaPropValue $info.Properties 'Manufacturer'
        $hasFeeder = $false
        if ($sw.ElapsedMilliseconds -lt 8000) {
          $dev = $null
          $srcItems = $null
          try {
            $dev = $info.Connect()
            $caps = Get-WiaPropValue $dev.Properties $WIA_PROP_DOC_HANDLING_CAP
            if ($null -ne $caps -and (([int]$caps -band $WIA_CAP_FEEDER) -ne 0)) {
              $hasFeeder = $true
            } else {
              $srcItems = Find-WiaSourceItems $dev
              if ($null -ne $srcItems.Feeder) { $hasFeeder = $true }
            }
          } catch {} finally {
            if ($null -ne $srcItems) {
              Release-ComSafe $srcItems.Flatbed
              Release-ComSafe $srcItems.Feeder
            }
            Release-ComSafe $dev
          }
        }
        $list += [PSCustomObject]@{
          id           = [string]$info.DeviceID
          name         = [string]$name
          manufacturer = [string]$mfr
          hasFeeder    = [bool]$hasFeeder
        }
      } finally {
        Release-ComSafe $info
      }
    }
    if ($list.Count -eq 0) {
      Emit-JsonResult '[]'
    } else {
      Emit-JsonResult (ConvertTo-Json -InputObject @($list) -Compress)
    }
    exit 0
  }

  # Action = scan
  if (-not $OutputDir) { throw 'OutputDir is required' }
  if (-not (Test-Path $OutputDir)) { New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null }

  $intent = switch ($ColorMode) {
    'color' { 1 }
    'gray'  { 2 }
    'bw'    { 4 }
    default { 1 }
  }
  $dataType = switch ($ColorMode) {
    'color' { 3 } # WIA_DATA_COLOR
    'gray'  { 2 } # WIA_DATA_GRAYSCALE
    'bw'    { 0 } # WIA_DATA_THRESHOLD
    default { 3 }
  }
  $bitDepth = switch ($ColorMode) {
    'color' { 24 }
    'gray'  { 8 }
    'bw'    { 1 }
    default { 24 }
  }

  if ($UseSystemDialog) {
    $dlg = $null
    $img = $null
    try {
      $dlg = New-Object -ComObject WIA.CommonDialog
      # 统计扫描仪数量：多台设备时弹出设备选择以避免忽略用户目标设备；使用正确的 MaximizeQuality (131072) 与 BMP 传输
      $scannerCount = 0
      for ($i = 1; $i -le $dm.DeviceInfos.Count; $i++) {
        $inf = $dm.DeviceInfos.Item($i)
        if ($inf.Type -eq $WIA_DEVICE_TYPE_SCANNER) { $scannerCount++ }
        Release-ComSafe $inf
      }
      $alwaysSelect = $scannerCount -gt 1
      try {
        $img = $dlg.ShowAcquireImage($WIA_DEVICE_TYPE_SCANNER, $intent, $WIA_BIAS_MAXIMIZE_QUALITY, $WIA_FORMAT_BMP, $alwaysSelect, $true, $false)
      } catch {
        throw "WIA_DIALOG_ERROR: $($_.Exception.Message)"
      }
      if ($null -eq $img) {
        Emit-JsonResult '{"canceled":true,"files":[]}'
        exit 0
      }
      $outFile = Join-Path $OutputDir 'page-001.png'
      Save-WiaImageAsPng $img $outFile
      Emit-JsonResult (ConvertTo-Json -InputObject @{ canceled = $false; files = @($outFile) } -Compress)
      exit 0
    } finally {
      Release-ComSafe $img
      Release-ComSafe $dlg
    }
  }

  # 查找目标扫描仪设备
  $targetInfo = $null
  for ($i = 1; $i -le $dm.DeviceInfos.Count; $i++) {
    $info = $dm.DeviceInfos.Item($i)
    if ($info.Type -ne $WIA_DEVICE_TYPE_SCANNER) {
      Release-ComSafe $info
      continue
    }
    if (-not $DeviceId -or $info.DeviceID -eq $DeviceId) {
      $targetInfo = $info
      break
    }
    Release-ComSafe $info
  }
  if (-not $targetInfo) {
    throw 'WIA_ERROR_NO_DEVICE'
  }

  $device = $null
  $srcItems = $null
  $item = $null
  try {
    $device = $targetInfo.Connect()
    if ($device.Items.Count -lt 1) {
      throw 'WIA_ERROR_NO_SCAN_ITEM'
    }

    $srcItems = Find-WiaSourceItems $device
    $caps = Get-WiaPropValue $device.Properties $WIA_PROP_DOC_HANDLING_CAP
    $supportsFeederCap = ($null -ne $caps -and (([int]$caps -band $WIA_CAP_FEEDER) -ne 0))

    if ($Source -eq 'feeder') {
      if ($null -ne $srcItems.Feeder) {
        $item = $srcItems.Feeder
        Set-WiaPropSafe $device.Properties $WIA_PROP_DOC_HANDLING_SEL $WIA_SEL_FEEDER
        Set-WiaPropSafe $device.Properties $WIA_PROP_PAGES 1
        Set-WiaPropSafe $item.Properties $WIA_PROP_PAGES 1
      } elseif ($supportsFeederCap) {
        Set-WiaPropSafe $device.Properties $WIA_PROP_DOC_HANDLING_SEL $WIA_SEL_FEEDER
        Set-WiaPropSafe $device.Properties $WIA_PROP_PAGES 1
        $item = $device.Items.Item(1)
      } else {
        throw 'WIA_ERROR_NO_FEEDER'
      }
    } else {
      if ($null -ne $srcItems.Flatbed) {
        $item = $srcItems.Flatbed
      } else {
        Set-WiaPropSafe $device.Properties $WIA_PROP_DOC_HANDLING_SEL $WIA_SEL_FLATBED
        $item = $device.Items.Item(1)
      }
    }

    # 先设置色彩意图、WIA 2.0 数据类型/位深与分辨率，随后重置完整扫描幅面（防止高 DPI 裁切左上角）
    Set-WiaPropSafe $item.Properties $WIA_PROP_CURRENT_INTENT $intent
    Set-WiaPropSafe $item.Properties $WIA_PROP_DATATYPE $dataType
    Set-WiaPropSafe $item.Properties $WIA_PROP_DEPTH $bitDepth
    Set-WiaPropSafe $item.Properties $WIA_PROP_HRES $Dpi
    Set-WiaPropSafe $item.Properties $WIA_PROP_VRES $Dpi
    Set-WiaPropSafe $item.Properties $WIA_PROP_XPOS 0
    Set-WiaPropSafe $item.Properties $WIA_PROP_YPOS 0
    Set-WiaPropMax $item.Properties $WIA_PROP_XEXTENT
    Set-WiaPropMax $item.Properties $WIA_PROP_YEXTENT

    $files = @()
    $pageIdx = 0
    $maxPages = if ($Source -eq 'feeder') { 100 } else { 1 }

    while ($pageIdx -lt $maxPages) {
      $img = $null
      try {
        $img = Transfer-WiaItem $item
        if ($null -eq $img) { break }
        $pageIdx++
        $outFile = Join-Path $OutputDir ('page-{0:D3}.png' -f $pageIdx)
        Save-WiaImageAsPng $img $outFile
        $files += $outFile
      } catch {
        $ex = $_.Exception
        while ($null -ne $ex.InnerException) { $ex = $ex.InnerException }
        $msg = $ex.Message
        $hr = Get-DeepHResultHex $_.Exception
        # 仅 WIA_ERROR_PAPER_EMPTY (0x80210003) 视为输稿器正常扫完；0x80210002 为卡纸必须显式报错
        if ($Source -eq 'feeder' -and $pageIdx -gt 0 -and ($hr -eq '0x80210003' -or $msg -match '0x80210003|paper empty|no more')) {
          break
        }
        throw "WIA_TRANSFER_FAILED [$hr]: $msg"
      } finally {
        Release-ComSafe $img
      }
    }

    Emit-JsonResult (ConvertTo-Json -InputObject @{ canceled = $false; files = @($files) } -Compress)
    exit 0
  } finally {
    if ($null -ne $srcItems) {
      if ($item -ne $srcItems.Flatbed) { Release-ComSafe $srcItems.Flatbed }
      if ($item -ne $srcItems.Feeder) { Release-ComSafe $srcItems.Feeder }
    }
    Release-ComSafe $item
    Release-ComSafe $device
    Release-ComSafe $targetInfo
  }
} finally {
  Release-ComSafe $dm
}
