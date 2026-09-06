# BetterPrint universal converter script.
# Called by the main process (convert.ts). Converts office documents to PDF
# using locally installed MS Office or WPS via COM automation.
#
# Usage:
#   powershell -File convert.ps1 -App Word           -InputPath <doc>  -OutputPath <pdf>
#   powershell -File convert.ps1 -App Excel          -InputPath <xls>  -OutputPath <pdf>
#   powershell -File convert.ps1 -App PowerPoint     -InputPath <ppt>  -OutputPath <pdf>
#   powershell -File convert.ps1 -App WpsWriter      -InputPath <doc>  -OutputPath <pdf>
#   powershell -File convert.ps1 -App WpsSpreadsheet -InputPath <xls>  -OutputPath <pdf>
#   powershell -File convert.ps1 -App WpsPresentation -InputPath <ppt> -OutputPath <pdf>
param(
  [Parameter(Mandatory = $true)][ValidateSet('Word', 'Excel', 'PowerPoint', 'WpsWriter', 'WpsSpreadsheet', 'WpsPresentation')][string]$App,
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$OutputPath
)

$ErrorActionPreference = 'Stop'

# ProgId + COM interface family per app. WPS ships a trio of components that
# mirror the MS object models (writer / spreadsheet / presentation).
$registry = @{
  'Word'            = @{ ProgId = 'Word.Application';    Family = 'writer' }
  'Excel'           = @{ ProgId = 'Excel.Application';   Family = 'spreadsheet' }
  'PowerPoint'      = @{ ProgId = 'PowerPoint.Application'; Family = 'presentation' }
  'WpsWriter'       = @{ ProgId = 'KWPS.Application';    Family = 'writer' }
  'WpsSpreadsheet'  = @{ ProgId = 'KET.Application';     Family = 'spreadsheet' }
  'WpsPresentation' = @{ ProgId = 'KWPP.Application';    Family = 'presentation' }
}

$entry = $registry[$App]
if (-not $entry) { throw "Unknown app: $App" }

# COM activation can transiently fail when another Word instance is
# starting up or shutting down; retry a few times before giving up.
$officeApp = $null
$lastError = $null
foreach ($i in 1..3) {
  try {
    $officeApp = New-Object -ComObject $entry.ProgId
    break
  } catch {
    $lastError = $_.Exception.Message
    Start-Sleep -Milliseconds 800
  }
}
if (-not $officeApp) {
  throw "ActivationFailed: $($entry.ProgId) - $lastError"
}

$officeApp.Visible = $false

try {
  switch ($entry.Family) {
    # wdFormatPDF = 17
    'writer' {
      $doc = $officeApp.Documents.Open($InputPath, $false, $true)
      try { $doc.SaveAs([ref]$OutputPath, [ref]17) } finally { $doc.Close($false) }
    }
    # xlTypePDF = 0
    'spreadsheet' {
      $wb = $officeApp.Workbooks.Open($InputPath, 0, $true)
      try { $wb.ExportAsFixedFormat(0, $OutputPath) } finally { $wb.Close($false) }
    }
    # ppSaveAsPDF = 32
    'presentation' {
      $pres = $officeApp.Presentations.Open($InputPath, $true, $false, $false)
      try { $pres.SaveAs($OutputPath, 32) } finally { $pres.Close() }
    }
  }
} finally {
  $officeApp.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($officeApp) | Out-Null
}
