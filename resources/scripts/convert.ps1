# BetterPrint universal converter script.
# Called by the main process (convert.ts). Converts office documents to PDF
# using locally installed MS Office or WPS via COM automation.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Word', 'Excel', 'PowerPoint', 'WpsWriter', 'WpsSpreadsheet', 'WpsPresentation')][string]$App,
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [string]$ErrorFile = '',
  [string]$PidFile = ''
)

$ErrorActionPreference = 'Stop'

function Write-Utf8File([string]$Path, [string]$Text) {
  if (-not $Path) { return }
  try {
    [System.IO.File]::WriteAllText($Path, $Text, [System.Text.UTF8Encoding]::new($false))
  } catch {}
}

function Release-ComSafe($obj) {
  if ($null -ne $obj) {
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($obj) | Out-Null } catch {}
  }
}

$registry = @{
  'Word'            = @{ ProgId = 'Word.Application';       Family = 'writer';       Proc = @('WINWORD') }
  'Excel'           = @{ ProgId = 'Excel.Application';      Family = 'spreadsheet';  Proc = @('EXCEL') }
  'PowerPoint'      = @{ ProgId = 'PowerPoint.Application'; Family = 'presentation'; Proc = @('POWERPNT') }
  'WpsWriter'       = @{ ProgId = 'KWPS.Application';       Family = 'writer';       Proc = @('wps') }
  'WpsSpreadsheet'  = @{ ProgId = 'KET.Application';        Family = 'spreadsheet';  Proc = @('et', 'wps') }
  'WpsPresentation' = @{ ProgId = 'KWPP.Application';       Family = 'presentation'; Proc = @('wpp', 'wps') }
}

$entry = $registry[$App]
if (-not $entry) {
  Write-Utf8File $ErrorFile "Unknown app: $App"
  throw "Unknown app: $App"
}

$officeApp = $null
$ownInstance = $false

try {
  # 记录启动前已存在的同类进程 PID，防止误关用户已打开的 PowerPoint/WPS 实例，同时用于超时清理新启 DCOM 进程
  $beforePids = @{}
  foreach ($pn in $entry.Proc) {
    foreach ($p in (Get-Process -Name $pn -ErrorAction SilentlyContinue)) {
      $beforePids[$p.Id] = $true
    }
  }
  $hadExistingProc = $beforePids.Count -gt 0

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

  # 查找本次 COM 激活新产生的进程 PID
  $newPid = $null
  foreach ($pn in $entry.Proc) {
    foreach ($p in (Get-Process -Name $pn -ErrorAction SilentlyContinue)) {
      if (-not $beforePids.ContainsKey($p.Id)) {
        $newPid = $p.Id
        break
      }
    }
    if ($null -ne $newPid) { break }
  }

  # 检查附着到的实例是否已有用户打开的文档（PowerPoint 与 WPS 均为单实例 COM）
  $existingDocs = 0
  try {
    switch ($entry.Family) {
      'writer'       { $existingDocs = [int]$officeApp.Documents.Count }
      'spreadsheet'  { $existingDocs = [int]$officeApp.Workbooks.Count }
      'presentation' { $existingDocs = [int]$officeApp.Presentations.Count }
    }
  } catch { $existingDocs = 0 }

  # 仅在新建了独立进程且原有文档数为 0 时才拥有生命周期（允许隐藏与 Quit），杜绝关闭用户正在编辑的文档
  $ownInstance = ($null -ne $newPid -or -not $hadExistingProc) -and ($existingDocs -eq 0)
  if ($ownInstance -and $null -ne $newPid) {
    Write-Utf8File $PidFile ([string]$newPid)
  }

  if ($ownInstance -and $entry.Family -ne 'presentation') {
    try { $officeApp.Visible = $false } catch {}
  }

  # 禁用宏自动执行（仅独立实例修改全局属性，避免影响用户当前编辑会话）
  $prevAutoSec = $null
  try {
    $prevAutoSec = $officeApp.AutomationSecurity
    $officeApp.AutomationSecurity = 3 # msoAutomationSecurityForceDisable
  } catch {}

  try {
    switch ($entry.Family) {
      # wdFormatPDF = 17, wdAlertsNone = 0
      'writer' {
        $prevAlerts = $null
        try { $prevAlerts = $officeApp.DisplayAlerts; $officeApp.DisplayAlerts = 0 } catch {}
        $doc = $null
        try {
          # 传入空密码参数，遇到加密文档立即报错而不在后台挂起密码弹窗
          try {
            $doc = $officeApp.Documents.Open($InputPath, $false, $true, $false, '')
          } catch {
            if ($_.Exception.Message -match 'password|密码|encrypt|加密|0x800A1520') { throw }
            $doc = $officeApp.Documents.Open($InputPath, $false, $true, $false)
          }
          # 优先使用 ExportAsFixedFormat（MS Word 与 WPS 均支持且无 [ref] 兼容性问题）
          try {
            $doc.ExportAsFixedFormat($OutputPath, 17)
          } catch {
            try {
              $doc.SaveAs($OutputPath, 17)
            } catch {
              $doc.SaveAs([ref]$OutputPath, [ref]17)
            }
          }
        } finally {
          if ($null -ne $doc) {
            try { $doc.Close($false) } catch {}
            Release-ComSafe $doc
          }
          if (-not $ownInstance -and $null -ne $prevAlerts) {
            try { $officeApp.DisplayAlerts = $prevAlerts } catch {}
          }
        }
      }
      # xlTypePDF = 0
      'spreadsheet' {
        $prevAlerts = $null
        try { $prevAlerts = $officeApp.DisplayAlerts; $officeApp.DisplayAlerts = $false } catch {}
        try { $officeApp.AskToUpdateLinks = $false } catch {}
        $wb = $null
        try {
          try {
            $wb = $officeApp.Workbooks.Open($InputPath, 0, $true, [Type]::Missing, '', '', $true)
          } catch {
            if ($_.Exception.Message -match 'password|密码|encrypt|加密') { throw }
            $wb = $officeApp.Workbooks.Open($InputPath, 0, $true)
          }
          $wb.ExportAsFixedFormat(0, $OutputPath)
        } finally {
          if ($null -ne $wb) {
            try { $wb.Close($false) } catch {}
            Release-ComSafe $wb
          }
          if (-not $ownInstance -and $null -ne $prevAlerts) {
            try { $officeApp.DisplayAlerts = $prevAlerts } catch {}
          }
        }
      }
      # ppSaveAsPDF = 32, ppAlertsNone = 1
      'presentation' {
        $prevAlerts = $null
        try { $prevAlerts = $officeApp.DisplayAlerts; $officeApp.DisplayAlerts = 1 } catch {}
        $pres = $null
        try {
          # PowerPoint 约定的 "path::password::writePassword" 语法：传空密码可使加密演示文稿立即失败而不弹密码框
          try {
            $pres = $officeApp.Presentations.Open("${InputPath}::::", $true, $false, $false)
          } catch {
            if ($_.Exception.Message -match 'password|密码|encrypt|加密') { throw }
            $pres = $officeApp.Presentations.Open($InputPath, $true, $false, $false)
          }
          $pres.SaveAs($OutputPath, 32)
        } finally {
          if ($null -ne $pres) {
            try { $pres.Close() } catch {}
            Release-ComSafe $pres
          }
          if (-not $ownInstance -and $null -ne $prevAlerts) {
            try { $officeApp.DisplayAlerts = $prevAlerts } catch {}
          }
        }
      }
    }
  } finally {
    if (-not $ownInstance -and $null -ne $prevAutoSec) {
      try { $officeApp.AutomationSecurity = $prevAutoSec } catch {}
    }
  }
} catch {
  $ex = $_.Exception
  while ($null -ne $ex.InnerException) { $ex = $ex.InnerException }
  Write-Utf8File $ErrorFile $ex.Message
  throw
} finally {
  if ($null -ne $officeApp) {
    if ($ownInstance) {
      try { $officeApp.Quit() } catch {}
    }
    Release-ComSafe $officeApp
  }
}
